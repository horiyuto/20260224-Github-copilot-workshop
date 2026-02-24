"""WebSocket ハンドラ — メッセージルーティング"""
import asyncio
import json
import logging
from typing import Optional

from fastapi import WebSocket, WebSocketDisconnect

from cli_bridge import CLIBridge
from config import Config

logger = logging.getLogger(__name__)


class WebSocketHandler:
    """WebSocket 接続を管理し、CLI Bridge と中継する"""

    def __init__(self, ws: WebSocket, config: Config) -> None:
        self._ws: WebSocket = ws
        self._config: Config = config
        self._bridge: Optional[CLIBridge] = None
        self._output_task: Optional[asyncio.Task] = None

    async def handle(self) -> None:
        """メインループ — 接続を受け付けメッセージをルーティングする"""
        await self._ws.accept()
        try:
            while True:
                raw = await self._ws.receive_text()
                data = json.loads(raw)
                msg_type = data.get("type")
                if msg_type == "session":
                    await self._handle_session(data)
                elif msg_type == "input":
                    await self._handle_input(data)
                elif msg_type == "resize":
                    await self._handle_resize(data)
        except WebSocketDisconnect:
            logger.info("WebSocket disconnected")
        finally:
            await self._cleanup()

    async def _handle_session(self, data: dict) -> None:
        action = data.get("action")
        if action == "start":
            if self._bridge is not None and self._bridge.is_alive:
                return
            try:
                self._bridge = CLIBridge(self._config)
                cols = data.get("cols", self._config.default_cols)
                rows = data.get("rows", self._config.default_rows)
                await self._bridge.start(cols, rows)
                await self._send_status("Session started", "running")
                self._output_task = asyncio.create_task(self._stream_output())
            except Exception as e:
                logger.exception("Failed to start session")
                await self._send_status(str(e), "error")
        elif action == "stop":
            if self._bridge is not None:
                await self._bridge.stop()
                await self._cleanup()
            await self._send_status("Session stopped", "stopped")

    async def _handle_input(self, data: dict) -> None:
        if self._bridge is not None and self._bridge.is_alive:
            await self._bridge.write(data["payload"])

    async def _handle_resize(self, data: dict) -> None:
        if self._bridge is not None and self._bridge.is_alive:
            await self._bridge.resize(data["cols"], data["rows"])

    async def _stream_output(self) -> None:
        """出力ストリーミングタスク — bridge の出力を WebSocket に中継する"""
        try:
            while self._bridge is not None and self._bridge.is_alive:
                text = await self._bridge.read()
                if text:
                    await self._send_output(text)
        except asyncio.CancelledError:
            pass
        except Exception:
            logger.exception("Error in output stream")

    async def _send_output(self, payload: str) -> None:
        await self._ws.send_text(json.dumps({
            "type": "output",
            "payload": payload,
        }))

    async def _send_status(self, payload: str, state: str) -> None:
        await self._ws.send_text(json.dumps({
            "type": "status",
            "payload": payload,
            "state": state,
        }))

    async def _cleanup(self) -> None:
        if self._output_task is not None:
            self._output_task.cancel()
            try:
                await self._output_task
            except asyncio.CancelledError:
                pass
            self._output_task = None
        if self._bridge is not None:
            await self._bridge.stop()
            self._bridge = None
