// 游戏构建流水号。账本是持久数据，与 Git 检出、构建输出和可清理缓存分离。
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

class GameBuildSerial {
    static prefix = '1.0.';
    static pattern = /^1\.0\.(0|[1-9]\d*)$/;

    constructor(projectId, floors, root = path.join(os.homedir(), '.local', 'share', 'codex-game-builds')) {
        if (typeof projectId !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(projectId)) {
            throw new Error('项目标识必须是稳定、非空的小写字母数字或带连字符、下划线的标识');
        }
        if (!Array.isArray(floors) || !floors.length) throw new Error('缺少版本基线');
        this.projectId = projectId;
        this.floor = Math.max(...floors.map(GameBuildSerial.parse));
        this.directory = path.join(root, projectId);
    }

    static parse(version) {
        const match = typeof version === 'string' && GameBuildSerial.pattern.exec(version);
        if (!match || !Number.isSafeInteger(Number(match[1]))) {
            throw new Error('构建版本须为 1.0. 加无前导零的安全整数');
        }
        return Number(match[1]);
    }

    highest() {
        let highest = this.floor;
        // 目录创建只在实际分配时进行。权限异常、损坏的版本记录不能误判为初次使用。
        let stat;
        try {
            stat = fs.lstatSync(this.directory);
        } catch (error) {
            if (error.code === 'ENOENT') return highest;
            throw error;
        }
        if (!stat.isDirectory()) throw new Error('构建号目录不是独立目录');
        for (const entry of fs.readdirSync(this.directory, {withFileTypes: true})) {
            const packed = entry.name.startsWith('packed-');
            const version = packed ? entry.name.slice('packed-'.length) : entry.name;
            if (!packed && !version.startsWith(GameBuildSerial.prefix)) continue;
            if (!entry.isFile()) throw new Error('构建号记录类型异常');
            const number = GameBuildSerial.parse(version);
            if (packed && !fs.lstatSync(path.join(this.directory,version), {throwIfNoEntry:false})?.isFile()) {
                throw new Error('封装记录缺少对应构建号，请核实持久记录');
            }
            highest = Math.max(highest, number);
        }
        return highest;
    }

    // 同一文件系统上独占建档是取号的提交点。失败后永久保留记录，不回滚或重用。
    claim(name) {
        GameBuildSerial.parse(name.startsWith('packed-') ? name.slice('packed-'.length) : name);
        try {
            fs.closeSync(fs.openSync(path.join(this.directory, name), 'wx', 0o600));
            return true;
        } catch (error) {
            if (error.code === 'EEXIST') return false;
            throw error;
        }
    }

    reserve() {
        fs.mkdirSync(this.directory, {recursive: true, mode: 0o700});
        for (let next = this.highest() + 1; Number.isSafeInteger(next); next++) {
            const version = GameBuildSerial.prefix + next;
            if (this.claim(version)) return version;
        }
        throw new Error('构建流水号超出安全整数范围');
    }

    // 一个编辑器原包只能把已经占用的号传给一次后加工。并行封装、重打和失败重试另取新号。
    packageVersion(reserved) {
        if (reserved !== undefined) {
            const value = GameBuildSerial.parse(reserved);
            const highest = this.highest();
            if (value > highest || !fs.lstatSync(path.join(this.directory, reserved), {throwIfNoEntry:false})?.isFile()) {
                throw new Error('找不到当前游戏的构建号记录，请核实原工程与账本');
            }
            if (value > this.floor && this.claim('packed-' + reserved)) return reserved;
        }
        const version = this.reserve();
        if (!this.claim('packed-' + version)) throw new Error('构建号已经被封装，请核实账本');
        return version;
    }
}

module.exports = GameBuildSerial;
