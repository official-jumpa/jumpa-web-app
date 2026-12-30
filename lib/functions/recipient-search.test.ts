import assert from "node:assert/strict";
import { after, before, describe, type TestContext, test } from "node:test";
import mongoose from "mongoose";
import { assertTestDatabase } from "@/lib/nimiq/test-db";

// connectDB reuses the connection opened below; left to itself it would find nothing here.
process.env.MONGO_URI = "mongodb://127.0.0.1:1/jumpa_recipients_test";

/** Test database; each run removes the rows it added and nothing else. */
const TEST_MONGO_URI =
  process.env.RECIPIENTS_TEST_MONGO_URI ??
  "mongodb://127.0.0.1:27017/jumpa_recipients_test?directConnection=true";
assertTestDatabase(TEST_MONGO_URI);

/** Random letters that open every tag of this run, so runs never meet. */
const STEM = `q${Array.from({ length: 6 }, () =>
  String.fromCharCode(97 + Math.floor(Math.random() * 26)),
).join("")}`;
const CROWD = 20;

let connected = false;
let find: typeof import("./recipientFunctions").findJumpaRecipients;
let ids: string[] = [];

const rows = () => mongoose.connection.collection<{ _id: string }>("user");
const wallets = () =>
  mongoose.connection.collection<{ _id: string }>("wallets");

/** A user with a wallet, as sign-up leaves them. */
const person = (handle: string, name: string, extra: object = {}) => ({
  user: {
    _id: `user_${handle}`,
    name,
    email: `${handle}@example.test`,
    jumpaTag: `@${handle}.jumpa`,
    status: "active",
    ...extra,
  },
  wallet: {
    _id: `wall_${handle}`,
    userId: `user_${handle}`,
    address: `address_${handle}`,
    addresses: { xlm: `G${handle}` },
  },
});

before(async () => {
  try {
    await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 2000 });
  } catch {
    return;
  }
  connected = true;
  globalThis._mongooseConn = mongoose.connection;
  find = (await import("./recipientFunctions")).findJumpaRecipients;

  const { User } = await import("@/models/User");
  const { Wallet } = await import("@/models/Wallet");
  assert.equal(User.collection.name, rows().collectionName);
  assert.equal(Wallet.collection.name, wallets().collectionName);

  // The exact tag is written last, behind more similar ones than a search reads.
  const people = [
    ...Array.from({ length: CROWD }, (_, i) =>
      person(`${STEM}${String.fromCharCode(97 + i)}`, "Someone Else"),
    ),
    person(`${STEM}_off`, "Closed Account", { status: "suspended" }),
    person(STEM, "The Right Person"),
  ];
  ids = people.map((entry) => entry.user._id);
  await rows().insertMany(people.map((entry) => entry.user));
  await wallets().insertMany(people.map((entry) => entry.wallet));
});

after(async () => {
  if (!connected) return;
  await rows().deleteMany({ _id: { $in: ids } });
  await wallets().deleteMany({ userId: { $in: ids } });
  await mongoose.disconnect();
});

const skip = (t: TestContext) => {
  if (!connected) t.skip("no local MongoDB");
  return !connected;
};

describe("finding who to send to by tag", () => {
  for (const typed of [`@${STEM}.jumpa`, `@${STEM}`, STEM]) {
    test(`the exact tag comes first however many are similar: ${typed.replace(STEM, "ada")}`, async (t) => {
      if (skip(t)) return;
      const found = await find(typed, "caller");
      assert.equal(found[0]?.name, "The Right Person");
      assert.equal(found.filter((one) => one.tag === STEM).length, 1);
    });
  }

  test("the start of a tag suggests the people whose tag opens with it", async (t) => {
    if (skip(t)) return;
    const found = await find(STEM.slice(0, 5), "caller");
    assert.ok(found.length > 1);
    assert.ok(found.every((one) => one.tag?.startsWith(STEM.slice(0, 5))));
  });

  test("never the caller, nor an account that is closed", async (t) => {
    if (skip(t)) return;
    const mine = await find(`@${STEM}`, `user_${STEM}`);
    assert.ok(mine.every((one) => one.tag !== STEM));
    assert.deepEqual(await find(`@${STEM}_off`, "caller"), []);
  });
});
