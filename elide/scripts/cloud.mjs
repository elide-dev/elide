// Copyright (c) 2026 Elide Technologies, Inc.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import { serve } from "./cloud-bridge.mjs";

const contract = JSON.parse(
  readFileSync(new URL("./cloud-tools.json", import.meta.url), "utf8"),
);
await serve(contract);
