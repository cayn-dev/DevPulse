"""Discover supported editor binaries without executing shell launchers."""
import json
import os
import shutil
from pathlib import Path
from app.core.config import settings

def vscode():
    candidates = []
    if settings.devpulse_data_dir:
        try:
            custom = json.loads((Path(settings.devpulse_data_dir) / "desktop-settings.json").read_text(encoding="utf-8")).get("vscodePath")
            if custom:
                candidates.append(Path(custom))
        except (OSError, ValueError):
            pass
    found = shutil.which("code")
    if found:
        launcher = Path(found)
        candidates.append(launcher.parent.parent / "Code.exe" if os.name == "nt" and launcher.suffix.lower() in {".cmd", ".bat"} else launcher)
    if os.name == "nt":
        for variable, suffix in (("LOCALAPPDATA", "Programs/Microsoft VS Code/Code.exe"), ("ProgramFiles", "Microsoft VS Code/Code.exe"), ("ProgramFiles(x86)", "Microsoft VS Code/Code.exe")):
            root = os.environ.get(variable)
            if root:
                candidates.append(Path(root) / suffix)
        try:
            import winreg
            for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
                try:
                    with winreg.OpenKey(hive, r"Software\Microsoft\Windows\CurrentVersion\App Paths\Code.exe") as key:
                        candidates.append(Path(winreg.QueryValueEx(key, "")[0]))
                except OSError:
                    pass
        except ImportError:
            pass
    for candidate in candidates:
        if candidate.is_file() and (os.name != "nt" or candidate.name.lower() in {"code.exe", "code - insiders.exe"}):
            return str(candidate.resolve())
    return None
