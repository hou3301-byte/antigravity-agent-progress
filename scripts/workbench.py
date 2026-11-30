import json
import re
from difflib import unified_diff
from pathlib import PurePosixPath
from urllib.parse import unquote, urlsplit

from usage import rpc, save_layout


PETS = ("off", "rover", "finch", "sprout")
DEFAULT = {
    "theme": "system", "picker": "flat", "glow": False,
    "pet": "off", "prop": 0, "partitions": False, "folders": [], "projects": {},
}
PREFERENCES = {"theme": ("system", "slate", "coal", "obsidian", "paper", "frost"),
               "picker": ("flat", "keys", "native"), "pet": PETS}
FOLDER_ID = re.compile(r"[a-f0-9-]{36}")


def clean_name(value):
    return value.strip() if isinstance(value, str) and 0 < len(value.strip()) <= 80 else None


def valid_id(value):
    return isinstance(value, str) and re.fullmatch(r"[a-zA-Z0-9_.:-]{1,160}", value)


def valid_preferences(value):
    if not isinstance(value, dict) or value.keys() != DEFAULT.keys():
        return False
    if any(value[key] not in choices for key, choices in PREFERENCES.items()):
        return False
    if type(value["prop"]) is not int or not 0 <= value["prop"] <= 11:
        return False
    if any(type(value[key]) is not bool for key in ("glow", "partitions")):
        return False
    folders, projects = value["folders"], value["projects"]
    if not isinstance(folders, list) or len(folders) > 128 or not isinstance(projects, dict) or len(projects) > 512:
        return False
    depths = {None: 0}
    for folder in folders:
        if not isinstance(folder, dict) or folder.keys() != {"id", "name", "parent"}:
            return False
        key, parent = folder["id"], folder["parent"]
        if (not isinstance(key, str) or not FOLDER_ID.fullmatch(key) or key in depths or
                (parent is not None and not isinstance(parent, str)) or parent not in depths or
                depths[parent] >= 3 or not clean_name(folder["name"])):
            return False
        depths[key] = depths[parent] + 1
    for key, project in projects.items():
        if not valid_id(key) or not isinstance(project, dict) or project.keys() != {"folder", "name"}:
            return False
        if not isinstance(project["folder"], str) or project["folder"] not in depths or not clean_name(project["name"]):
            return False
    return True


def load_preferences(path):
    try:
        with path.open(encoding="utf-8") as stream:
            value = json.loads(stream.read(512 * 1024))
        had_language = isinstance(value, dict) and "language" in value
        if had_language:
            del value["language"]
        if valid_preferences(value):
            if had_language:
                try:
                    save_layout(path, value)
                except OSError:
                    pass
            return value
    except (OSError, ValueError):
        pass
    return DEFAULT


def update_preferences(path, saved, update):
    if not isinstance(update, dict) or update.get("base") != saved:
        return saved
    value = update.get("value")
    if not valid_preferences(value) or value == saved:
        return saved
    save_layout(path, value)
    return value


def turn_preview(endpoint, conversation, step, file_index):
    query = {"conversationId": conversation, "stepIndex": step}
    summary = rpc(endpoint, "GetTurnDiff", {**query, "statsOnly": True}).get("fileDiffs", {})
    uris = [uri for uri, entry in sorted(summary.items()) if not entry.get("isArtifactFile")]
    files = [{"name": unquote(PurePosixPath(urlsplit(uri).path).name) or uri,
              "additions": summary[uri].get("additions", 0), "deletions": summary[uri].get("deletions", 0)}
             for uri in uris]
    if not 0 <= file_index < len(files):
        return {"files": files}
    uri = uris[file_index]
    entry = rpc(endpoint, "GetTurnDiff", {**query, "fileUris": [uri]}).get("fileDiffs", {}).get(uri, {})
    before, after = entry.get("originalContents", ""), entry.get("modifiedContents", "")
    if (not isinstance(before, str) or not isinstance(after, str) or max(len(before), len(after)) > 80000
            or max(before.count("\n"), after.count("\n")) > 2000 or "\0" in before or "\0" in after):
        return {"files": files, "limited": True}
    lines = list(unified_diff(before.splitlines(keepends=True), after.splitlines(keepends=True), n=3, lineterm=""))[2:]
    return {"files": files, "lines": [line.rstrip("\r\n") for line in lines[:400]], "limited": len(lines) > 400}
