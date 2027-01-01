const fs = require("node:fs/promises");
const path = require("node:path");

const MAX_FILES_PER_BATCH = 50;

function safeName(filePath) {
  return typeof filePath === "string" && filePath.length > 0
    ? path.basename(filePath).replace(/[\r\n]/g, " ")
    : "Dropped item";
}

function fileError(error) {
  if (error && error.code === "ENOENT") return "File no longer exists.";
  if (error && (error.code === "EACCES" || error.code === "EPERM")) return "Nimbus does not have permission to delete this file.";
  return "Could not delete this file.";
}

async function inspectDroppedFiles(paths) {
  if (!Array.isArray(paths)) {
    return { files: [], results: [{ name: "Dropped items", ok: false, error: "Invalid file list." }] };
  }
  if (paths.length > MAX_FILES_PER_BATCH) {
    return {
      files: [],
      results: [{ name: "Dropped items", ok: false, error: `Drop no more than ${MAX_FILES_PER_BATCH} files per batch.` }]
    };
  }

  const files = [];
  const results = [];
  const seen = new Set();
  for (const filePath of paths) {
    if (typeof filePath !== "string" || !path.isAbsolute(filePath)) {
      results.push({ name: "Dropped item", ok: false, error: "Nimbus could not identify this file." });
      continue;
    }
    if (seen.has(filePath)) continue;
    seen.add(filePath);

    try {
      const stat = await fs.lstat(filePath);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        results.push({ name: safeName(filePath), ok: false, error: "Only regular files can be deleted; folders and aliases are skipped." });
        continue;
      }
      files.push({ path: filePath, name: safeName(filePath) });
    } catch (error) {
      results.push({ name: safeName(filePath), ok: false, error: fileError(error) });
    }
  }
  return { files, results };
}

async function permanentlyDeleteFiles(paths) {
  const inspection = await inspectDroppedFiles(paths);
  const results = [...inspection.results];
  for (const file of inspection.files) {
    try {
      await fs.unlink(file.path);
      results.push({ name: file.name, ok: true });
    } catch (error) {
      results.push({ name: file.name, ok: false, error: fileError(error) });
    }
  }
  return results;
}

module.exports = { inspectDroppedFiles, permanentlyDeleteFiles };
