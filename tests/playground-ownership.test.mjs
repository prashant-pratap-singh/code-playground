import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import "./helpers/load.mjs";

// Minimal in-memory stand-in for the Prisma calls these actions make.
const matches = (row, where) => Object.entries(where).every(([k, v]) => v === undefined || row[k] === v);

let playgrounds;
let files;

const db = {
  playground: {
    findUnique: async ({ where }) => {
      const row = playgrounds.find((p) => matches(p, where));
      return row ? { ...row, templateFiles: files.filter((f) => f.playgroundId === row.id) } : null;
    },
    findMany: async ({ where }) => playgrounds.filter((p) => matches(p, where)),
    create: async ({ data }) => {
      const row = { ...data, id: `copy-${playgrounds.length}` };
      playgrounds.push(row);
      return row;
    },
    update: async ({ where, data }) => {
      const row = playgrounds.find((p) => matches(p, where));
      if (!row) throw new Error("Record not found");
      return Object.assign(row, data);
    },
    delete: async ({ where }) => {
      const row = playgrounds.find((p) => matches(p, where));
      if (!row) throw new Error("Record not found");
      playgrounds = playgrounds.filter((p) => p !== row);
      return row;
    },
  },
  templateFile: {
    upsert: async ({ where, create, update }) => {
      const row = files.find((f) => matches(f, where));
      if (row) return Object.assign(row, update);
      files.push({ ...create });
      return create;
    },
  },
};

globalThis.__fakes = { db, user: undefined };
const actions = await import("@/features/playground/actions");

const owner = { id: "owner" };
const intruder = { id: "intruder" };
const as = (user) => (globalThis.__fakes.user = user);

beforeEach(() => {
  playgrounds = [{ id: "p1", title: "Mine", description: "", template: "REACT", userId: "owner" }];
  files = [{ playgroundId: "p1", content: "original" }];
});

for (const [label, user] of [["another user", intruder], ["a signed-out visitor", undefined]]) {
  test(`${label} cannot delete a playground`, async () => {
    as(user);
    await actions.deleteProjectById("p1").catch(() => {});
    assert.equal(playgrounds.length, 1);
  });

  test(`${label} cannot rename a playground`, async () => {
    as(user);
    await actions.editProjectById("p1", { title: "Hacked", description: "" }).catch(() => {});
    assert.equal(playgrounds[0].title, "Mine");
  });

  test(`${label} cannot duplicate a playground`, async () => {
    as(user);
    await actions.duplicateProjectById("p1").catch(() => {});
    assert.equal(playgrounds.length, 1);
  });

  test(`${label} cannot overwrite saved code`, async () => {
    as(user);
    await actions.SaveUpdatedCode("p1", { folderName: "Root", items: [] });
    assert.equal(files[0].content, "original");
  });
}

test("a signed-out visitor cannot read playgrounds", async () => {
  as(undefined);
  assert.ok(!(await actions.getPlaygroundById("p1")));
  assert.deepEqual((await actions.getAllPlaygroundForUser()) ?? [], []);
});

test("editing cannot move a playground to another owner", async () => {
  as(owner);
  await actions.editProjectById("p1", { title: "New", description: "d", userId: "intruder" });
  assert.equal(playgrounds[0].title, "New");
  assert.equal(playgrounds[0].userId, "owner");
});

test("the owner can still save, rename, duplicate and delete", async () => {
  as(owner);
  assert.ok(await actions.SaveUpdatedCode("p1", { folderName: "Root", items: [] }));
  assert.notEqual(files[0].content, "original");
  await actions.editProjectById("p1", { title: "Renamed", description: "" });
  assert.equal(playgrounds[0].title, "Renamed");
  await actions.duplicateProjectById("p1");
  assert.equal(playgrounds.length, 2);
  await actions.deleteProjectById("p1");
  assert.equal(playgrounds.length, 1);
});
