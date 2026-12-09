import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "./load-source.mjs";

const source = "../src/lib/prepare-profile-avatar.ts";
const largeImage = () => new File([new Uint8Array(350_000)], "profile.jpg", { type: "image/jpeg" });

test("preparing an avatar downsizes a large upload and keeps its aspect ratio", async () => {
  let closed = false;
  const bitmap = { width: 2048, height: 1024, close() { closed = true; } };
  const canvas = {
    getContext: () => ({ drawImage: (...args) => assert.deepEqual(args, [bitmap, 0, 0, 512, 256]) }),
    toBlob: (callback, type) => callback(new Blob(["small image"], { type })),
  };
  const { prepareProfileAvatar } = loadSource(source, {
    File, createImageBitmap: async () => bitmap, document: { createElement: () => canvas },
  });
  const result = await prepareProfileAvatar(largeImage());
  assert.equal(result.type, "image/webp");
  assert.equal(result.name, "profile.webp");
  assert.equal(canvas.width, 512);
  assert.equal(canvas.height, 256);
  assert.ok(closed);
});

test("preparing an avatar keeps the file if image decoding fails", async () => {
  const { prepareProfileAvatar } = loadSource(source, {
    createImageBitmap: async () => { throw new Error("Unavailable decoder"); },
  });
  const image = largeImage();
  assert.equal(await prepareProfileAvatar(image), image);
});

test("preparing an avatar preserves oversized dimensions for server validation", async () => {
  let closed = false;
  const { prepareProfileAvatar } = loadSource(source, {
    createImageBitmap: async () => ({ width: 5000, height: 1000, close() { closed = true; } }),
  });
  const image = largeImage();
  assert.equal(await prepareProfileAvatar(image), image);
  assert.ok(closed);
});
