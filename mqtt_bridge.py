#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
坦克大战 (Tank Fight) — 免费公网云中继桥接模块 (基于标准 MQTT v3.1.1 over TLS)
零第三方依赖（仅使用 Python 3 标准库 asyncio + ssl + struct + json）
默认接入在线运行的 EMQX 免费公共云服务器集群：
  - global : broker.emqx.io:8883     (全球互通节点，支持跨国/跨网公网联机)
  - cn     : broker-cn.emqx.io:8883  (国内腾讯云上海节点，国内跨省低延迟联机)
"""

import asyncio
import json
import random
import ssl
import struct


PUBLIC_CLUSTERS = {
    "global": {
        "label": "全球互通公网服 (broker.emqx.io)",
        "host": "broker.emqx.io",
        "port": 8883,
        "tls": True,
    },
    "cn": {
        "label": "国内加速公网服 (broker-cn.emqx.io)",
        "host": "broker-cn.emqx.io",
        "port": 8883,
        "tls": True,
    },
}

TOPIC_PREFIX = "tankfight_mp_v2"


def encode_varlen(length):
    out = bytearray()
    while True:
        byte = length % 128
        length //= 128
        if length > 0:
            byte |= 0x80
        out.append(byte)
        if length == 0:
            break
    return bytes(out)


async def read_varlen(reader):
    multiplier = 1
    value = 0
    while True:
        b = (await reader.readexactly(1))[0]
        value += (b & 0x7F) * multiplier
        if (b & 0x80) == 0:
            break
        multiplier *= 128
        if multiplier > 128 * 128 * 128:
            raise ValueError("Invalid MQTT remaining length")
    return value


def pack_utf8(text):
    raw = text.encode("utf-8")
    return struct.pack(">H", len(raw)) + raw


class PublicCloudBridge:
    """
    轻量异步 MQTT 3.1.1 客户端，负责打通不同 NAT 内网下 Windows / Mac 玩家的公网房间寻址与实时同步
    """

    def __init__(self, cluster_key="global"):
        self.cluster_key = cluster_key if cluster_key in PUBLIC_CLUSTERS else "global"
        self.node_id = f"tf_{random.randint(1000000, 9999999)}"
        self.reader = None
        self.writer = None
        self.connected = False
        self.topic_handlers = {}  # exact_topic -> set of callbacks(topic, dict_msg)
        self._pkt_id = 1
        self._task = None
        self._ping_task = None
        self._write_lock = asyncio.Lock()
        self._stopping = False
        self._ready_event = asyncio.Event()

    @property
    def cluster_info(self):
        return PUBLIC_CLUSTERS[self.cluster_key]

    def start(self):
        self._stopping = False
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._maintain_connection())

    async def switch_cluster(self, cluster_key):
        if cluster_key not in PUBLIC_CLUSTERS or cluster_key == self.cluster_key:
            return
        self.cluster_key = cluster_key
        await self.close_transport()

    async def wait_connected(self, timeout=3.5):
        if self.connected:
            return True
        try:
            await asyncio.wait_for(self._ready_event.wait(), timeout=timeout)
            return self.connected
        except asyncio.TimeoutError:
            return False

    def _next_pkt_id(self):
        self._pkt_id = (self._pkt_id % 65000) + 1
        return self._pkt_id

    async def _maintain_connection(self):
        while not self._stopping:
            info = self.cluster_info
            try:
                ssl_ctx = ssl.create_default_context() if info["tls"] else None
                reader, writer = await asyncio.wait_for(
                    asyncio.open_connection(info["host"], info["port"], ssl=ssl_ctx),
                    timeout=6.0,
                )
                self.reader = reader
                self.writer = writer

                # 发送 MQTT CONNECT 报文 (Clean Session = 1, KeepAlive = 25s)
                var_head = b"\x00\x04MQTT\x04\x02\x00\x19"
                payload = pack_utf8(f"{self.node_id}_{random.randint(100, 999)}")
                connect_pkt = b"\x10" + encode_varlen(len(var_head) + len(payload)) + var_head + payload
                writer.write(connect_pkt)
                await writer.drain()

                # 读取 CONNACK
                b0 = (await asyncio.wait_for(reader.readexactly(1), timeout=5.0))[0]
                rem_len = await asyncio.wait_for(read_varlen(reader), timeout=5.0)
                connack_body = await asyncio.wait_for(reader.readexactly(rem_len), timeout=5.0)
                if (b0 & 0xF0) != 0x20 or len(connack_body) < 2 or connack_body[1] != 0:
                    raise ConnectionError("MQTT CONNACK rejected")

                self.connected = True
                self._ready_event.set()
                print(f"[公网联机] 已连接免费公共云服务器: {info['label']}")

                # 重新订阅当前所有活跃房间主题
                for topic in list(self.topic_handlers.keys()):
                    await self._send_subscribe(topic)

                self._ping_task = asyncio.create_task(self._keepalive_loop())
                await self._read_loop(reader)

            except asyncio.CancelledError:
                break
            except Exception as exc:
                if self.connected:
                    print(f"[公网联机] 公网云服务器连接波动 ({exc})，正在自动重连...")
            finally:
                self.connected = False
                self._ready_event.clear()
                if self._ping_task:
                    self._ping_task.cancel()
                    self._ping_task = None
                await self.close_transport()

            if not self._stopping:
                await asyncio.sleep(1.5)

    async def _keepalive_loop(self):
        while self.connected and not self._stopping:
            await asyncio.sleep(15.0)
            if self.writer and not self.writer.is_closing():
                try:
                    async with self._write_lock:
                        self.writer.write(b"\xc0\x00")
                        await self.writer.drain()
                except Exception:
                    break

    async def _read_loop(self, reader):
        try:
            while not self._stopping:
                b0 = (await reader.readexactly(1))[0]
                rem_len = await read_varlen(reader)
                body = await reader.readexactly(rem_len) if rem_len > 0 else b""

                pkt_type = b0 & 0xF0
                if pkt_type == 0x30:  # PUBLISH
                    qos = (b0 >> 1) & 0x03
                    if len(body) < 2:
                        continue
                    tlen = struct.unpack(">H", body[:2])[0]
                    topic = body[2 : 2 + tlen].decode("utf-8", errors="ignore")
                    offset = 2 + tlen + (2 if qos > 0 else 0)
                    raw_payload = body[offset:]
                    try:
                        data = json.loads(raw_payload.decode("utf-8"))
                    except Exception:
                        continue

                    callbacks = list(self.topic_handlers.get(topic, ()))
                    for cb in callbacks:
                        try:
                            res = cb(topic, data)
                            if asyncio.iscoroutine(res):
                                asyncio.create_task(res)
                        except Exception:
                            pass
        except (asyncio.IncompleteReadError, ConnectionError, asyncio.CancelledError):
            return

    async def _send_subscribe(self, topic):
        if not self.connected or not self.writer or self.writer.is_closing():
            return
        pkt_id = self._next_pkt_id()
        var_head = struct.pack(">H", pkt_id)
        payload = pack_utf8(topic) + b"\x00"  # QoS 0
        pkt = b"\x82" + encode_varlen(len(var_head) + len(payload)) + var_head + payload
        async with self._write_lock:
            self.writer.write(pkt)
            await self.writer.drain()

    async def _send_unsubscribe(self, topic):
        if not self.connected or not self.writer or self.writer.is_closing():
            return
        pkt_id = self._next_pkt_id()
        var_head = struct.pack(">H", pkt_id)
        payload = pack_utf8(topic)
        pkt = b"\xa2" + encode_varlen(len(var_head) + len(payload)) + var_head + payload
        async with self._write_lock:
            self.writer.write(pkt)
            await self.writer.drain()

    async def subscribe(self, full_topic, callback):
        first = full_topic not in self.topic_handlers
        self.topic_handlers.setdefault(full_topic, set()).add(callback)
        if first and self.connected:
            try:
                await self._send_subscribe(full_topic)
            except Exception:
                pass

    async def unsubscribe(self, full_topic, callback):
        cbs = self.topic_handlers.get(full_topic)
        if not cbs:
            return
        cbs.discard(callback)
        if not cbs:
            del self.topic_handlers[full_topic]
            if self.connected:
                try:
                    await self._send_unsubscribe(full_topic)
                except Exception:
                    pass

    async def publish(self, full_topic, obj):
        if not self.connected or not self.writer or self.writer.is_closing():
            return False
        var_head = pack_utf8(full_topic)
        payload = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        pkt = b"\x30" + encode_varlen(len(var_head) + len(payload)) + var_head + payload
        try:
            async with self._write_lock:
                self.writer.write(pkt)
                await self.writer.drain()
            return True
        except Exception:
            return False

    async def close_transport(self):
        w = self.writer
        self.writer = None
        self.reader = None
        if w:
            try:
                w.close()
                await w.wait_closed()
            except Exception:
                pass

    async def stop(self):
        self._stopping = True
        if self._task:
            self._task.cancel()
        await self.close_transport()


def room_req_topic(room_code):
    return f"{TOPIC_PREFIX}/room/{room_code}/req"


def room_state_topic(room_code):
    return f"{TOPIC_PREFIX}/room/{room_code}/state"


def client_direct_topic(client_id):
    return f"{TOPIC_PREFIX}/client/{client_id}"
