"""Copilot CLI Bridge — PTY を使った CLI プロセス制御"""
import asyncio
import logging
from typing import Optional

import pexpect

from config import Config

logger = logging.getLogger(__name__)


class CLIBridge:
    """Copilot CLI のプロセスを PTY 経由で管理する"""

    def __init__(self, config: Config) -> None:
        self._config: Config = config
        self._process: Optional[pexpect.spawn] = None
        self._output_queue: asyncio.Queue[str] = asyncio.Queue()
        self._reader_task: Optional[asyncio.Task] = None

    async def start(self, cols: int = 120, rows: int = 40) -> None:
        """CLI プロセスを起動し、出力読み取りタスクを開始する"""
        try:
            self._process = pexpect.spawn(
                self._config.copilot_cmd, encoding="utf-8"
            )
            self._process.setwinsize(rows, cols)
            self._reader_task = asyncio.create_task(self._read_output())
            logger.info("CLI process started: %s", self._config.copilot_cmd)
        except pexpect.ExceptionPexpect as e:
            logger.error("Failed to start CLI process: %s", e)
            raise

    async def stop(self) -> None:
        """プロセスと読み取りタスクを停止する（冪等）"""
        if self._reader_task is not None:
            self._reader_task.cancel()
            try:
                await self._reader_task
            except asyncio.CancelledError:
                pass
            self._reader_task = None

        if self._process is not None:
            if self._process.isalive():
                self._process.close(force=True)
            self._process = None

        logger.info("CLI process stopped")

    async def write(self, data: str) -> None:
        """stdin にデータを書き込む"""
        if self._process is not None and self._process.isalive():
            await asyncio.get_event_loop().run_in_executor(
                None, self._process.send, data
            )

    async def resize(self, cols: int, rows: int) -> None:
        """ターミナルサイズを変更する"""
        if self._process is not None and self._process.isalive():
            self._process.setwinsize(rows, cols)

    async def read(self) -> str:
        """出力キューから次のデータを取得する"""
        return await self._output_queue.get()

    @property
    def is_alive(self) -> bool:
        """プロセスが生存しているかを返す"""
        return self._process is not None and self._process.isalive()

    async def _read_output(self) -> None:
        """CLI プロセスの出力を非同期で読み取り、キューに投入する"""
        loop = asyncio.get_event_loop()
        try:
            while True:
                try:
                    data = await loop.run_in_executor(
                        None, self._process.read_nonblocking, 4096, 0.1
                    )
                    if data:
                        await self._output_queue.put(data)
                except pexpect.TIMEOUT:
                    continue
                except pexpect.EOF:
                    logger.info("CLI process EOF")
                    break
        except asyncio.CancelledError:
            logger.debug("Output reader task cancelled")
        except Exception as e:
            logger.error("Output reader error: %s", e)
