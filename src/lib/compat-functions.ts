// Functions the model sometimes calls although the library does not define
// them. They are added to this app's library so pages that use them render and
// evaluate (the data charts ask for @Len and @SecondLast) instead of returning
// null and reporting an unknown-function parser error.

import { defineFunction } from "@openuidev/react-lang";
import { z } from "zod/v4";

export const compatFunctions = [
  defineFunction({
    name: "Len",
    description: "Number of items in a list or characters in text (same as @Count for lists)",
    params: z.object({ value: z.union([z.array(z.any()), z.string()]) }),
    returns: z.number(),
    fn: ({ value }) => (Array.isArray(value) || typeof value === "string" ? value.length : 0),
  }),
  defineFunction({
    name: "SecondLast",
    description: "The item before the last one in a list; null when the list has fewer than 2 items",
    params: z.object({ list: z.array(z.any()) }),
    returns: z.any(),
    fn: ({ list }) => (list.length >= 2 ? (list[list.length - 2] ?? null) : null),
  }),
];
