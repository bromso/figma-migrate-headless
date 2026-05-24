# Manual Integration Fixture

This directory holds a Figma file (committed as a `.fig`) used for end-to-end smoke-testing the Migrate-to-Headless plugin. There is no headless Figma API runner, so manual verification is the release gate for the migration engine.

## Required contents

1. **One refactored "Button" main component** with:
   - A variable collection named "Size" with modes `sm`, `md`, `lg`.
   - One slot property named `icon-slot`.
   - One instance property named `type` with values `primary` / `secondary`.
   - No `Size`, `Type`, `Icon`, or `State` variant properties (the refactor is in-place).
2. **An "Orphaned instances" page** containing 20 Button instances created BEFORE the refactor, each carrying orphaned `Size`/`Type`/`Icon`/`State` property values across all combinations.
3. **A "Nested" frame** containing a Card → Button so the nested-instance ordering is exercised.

## Smoke test script

Run before tagging a release:

1. Open `apps/design-plugin/fixtures/migration-fixture.fig` in Figma.
2. Run the plugin in Author mode: select the Button main, define the four rules from the design spec, save.
3. Run the plugin in Consumer mode: select the "Orphaned instances" page, scan, review report, apply.
4. Expect: report shows 20 candidates, ≥1 warning per orphan rule, 0 errors. Apply succeeds; Ctrl+Z reverts all 20 in one step.
5. Repeat for the "Nested" frame; expect Card to migrate after Button (inside-out).
