const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { afterEach, test } = require("node:test");
const { inspectDroppedFiles, permanentlyDeleteFiles } = require("./file-cleanup.cjs");

let tempDir;

afterEach(async () => {
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

async function makeTempDir() {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "nimbus-file-cleanup-"));
  return tempDir;
}

test("permanently deletes a dropped regular file", async () => {
  const dir = await makeTempDir();
  const filePath = path.join(dir, "remove-me.txt");
  await fs.writeFile(filePath, "test data");

  const results = await permanentlyDeleteFiles([filePath]);

  assert.deepEqual(results, [{ name: "remove-me.txt", ok: true }]);
  await assert.rejects(fs.lstat(filePath), { code: "ENOENT" });
});

test("refuses to delete directories and symbolic links", async () => {
  const dir = await makeTempDir();
  const target = path.join(dir, "target.txt");
  const alias = path.join(dir, "alias.txt");
  await fs.writeFile(target, "keep this");
  await fs.symlink(target, alias);

  const inspection = await inspectDroppedFiles([dir, alias]);

  assert.equal(inspection.files.length, 0);
  assert.equal(inspection.results.length, 2);
  assert.equal((await fs.readFile(target, "utf8")), "keep this");
  await fs.lstat(alias);
});

test("rejects batches larger than fifty files", async () => {
  const results = await permanentlyDeleteFiles(Array.from({ length: 51 }, (_, index) => `/tmp/nimbus-${index}`));

  assert.deepEqual(results, [{
    name: "Dropped items",
    ok: false,
    error: "Drop no more than 50 files per batch."
  }]);
});
