#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SingStudio - 共用 Python 建置工具模組
提供 Windows UTF-8 控制台初始化、package.json 檢查、dist/ 既有產物備份還原與步驟執行。
"""

import os
import shutil
import subprocess
import sys
import tempfile


def configure_utf8_console() -> None:
    """在 Windows 控制台啟用 UTF-8 輸出編碼。"""
    if sys.platform == "win32":
        try:
            sys.stdout.reconfigure(encoding="utf-8")
            sys.stderr.reconfigure(encoding="utf-8")
        except Exception:
            pass


def ensure_package_json(base_dir: str) -> None:
    """確認專案根目錄存在 package.json，否則中止建置。"""
    if not os.path.exists(os.path.join(base_dir, "package.json")):
        print(f"[ERROR] 找不到 package.json: {base_dir}")
        sys.exit(1)


def run_step(
    cmd: list[str],
    cwd: str,
    fail_message: str | None = None,
    shell: bool = True,
    warn_only: bool = False,
) -> int:
    """執行單一建置外部指令，依 warn_only 決定失敗時警告或直接中止。"""
    res = subprocess.run(cmd, cwd=cwd, shell=shell)
    if res.returncode != 0:
        if fail_message:
            print(fail_message)
        if not warn_only:
            sys.exit(res.returncode)
    return res.returncode


def backup_dist_artifacts(
    dist_dir: str,
    extension: str,
    temp_prefix: str,
    label: str,
) -> tuple[str, list[str]]:
    """
    將 dist/ 中指定副檔名之既有產物備份至系統暫存目錄，
    避免 vite build (emptyOutDir) 清空 dist/ 時遺失其他平台的建置產物。
    """
    backup_dir = tempfile.mkdtemp(prefix=temp_prefix)
    preserved: list[str] = []
    ext_lower = extension.lower()

    if os.path.exists(dist_dir):
        for item in os.listdir(dist_dir):
            src = os.path.join(dist_dir, item)
            if item.lower().endswith(ext_lower) and os.path.isfile(src):
                try:
                    shutil.copy2(src, os.path.join(backup_dir, item))
                    preserved.append(item)
                except Exception as e:
                    print(f"  [WARN] 備份 {item} 失敗: {e}")
        if preserved:
            print(f"  已備份既有 {label} 至暫存區: {', '.join(preserved)}")

    return backup_dir, preserved


def restore_dist_artifacts(
    dist_dir: str,
    backup_dir: str,
    preserved: list[str],
    extension: str | None = None,
    extra_sync_dir: str | None = None,
) -> list[str]:
    """
    還原先前備份的 dist/ 產物並清除暫存目錄；
    若提供 extra_sync_dir 與 extension，會一併同步該目錄內同副檔名之最新檔案。
    """
    restored: list[str] = []
    for name in preserved:
        backup_file = os.path.join(backup_dir, name)
        dest_file = os.path.join(dist_dir, name)
        if os.path.exists(backup_file) and not os.path.exists(dest_file):
            try:
                shutil.copy2(backup_file, dest_file)
                restored.append(name)
            except Exception as e:
                print(f"  [WARN] 還原 {name} 失敗: {e}")

    if extra_sync_dir and extension and os.path.isdir(extra_sync_dir):
        ext_lower = extension.lower()
        for item in os.listdir(extra_sync_dir):
            if item.lower().endswith(ext_lower):
                src_file = os.path.join(extra_sync_dir, item)
                dst_file = os.path.join(dist_dir, item)
                if os.path.isfile(src_file):
                    try:
                        if not os.path.exists(dst_file) or (
                            os.path.getsize(src_file) != os.path.getsize(dst_file)
                        ):
                            shutil.copy2(src_file, dst_file)
                    except Exception as e:
                        print(f"  [WARN] 同步 {item} 失敗: {e}")

    try:
        shutil.rmtree(backup_dir, ignore_errors=True)
    except Exception:
        pass

    if extra_sync_dir and extension and os.path.isdir(dist_dir):
        ext_lower = extension.lower()
        return [
            name
            for name in os.listdir(dist_dir)
            if name.lower().endswith(ext_lower)
            and os.path.isfile(os.path.join(dist_dir, name))
        ]
    return restored
