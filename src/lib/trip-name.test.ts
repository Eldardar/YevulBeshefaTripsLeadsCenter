// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { matchTrip } from "./trip-name";

const trip = (internalName: string, publicName: string | null = null) => ({ internalName, publicName });
const north = trip("מזרח סיני צפוני");
const medium = trip("מזרח סיני צפוני בינוני");

test("a website name with the destination in front finds the CRM trip", () => {
  assert.equal(matchTrip("סיני - מזרח סיני צפוני בינוני", [north, medium]), medium);
  assert.equal(matchTrip("סיני – מזרח סיני צפוני", [north, medium]), north);
  const ramon = trip("הר הנגב - שן רמון");
  assert.equal(matchTrip("ישראל - הר הנגב - שן רמון", [north, ramon]), ramon);
});

test("an exact name wins over a name without its destination", () => {
  const full = trip("סיני - מזרח סיני צפוני");
  assert.equal(matchTrip("סיני - מזרח סיני צפוני", [north, full]), full);
});

test("unknown, partial and ambiguous names match nothing", () => {
  assert.equal(matchTrip("סיני - טרק לאום שומר", [north, medium]), null);
  assert.equal(matchTrip("מזרח סיני", [north, medium]), null);
  assert.equal(matchTrip("נפאל קלאסי - מזרח סיני צפוני", [north]), null);
  assert.equal(matchTrip("סיני - טרק", [trip("טרק"), trip("טרק ")]), null);
  assert.equal(matchTrip("", [north]), null);
});
