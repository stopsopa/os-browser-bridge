/**
 * node --env-file .env automation/example017_radio_click.ts
 * DUMP_state_other=1 node --env-file .env automation/example017_radio_click.ts
 *
 * Example of choosing radio buttons with setChecked(), default method "click", on test page
 * server/public/automation/example017_radio_click.html.
 * Challenge of the page: two groups of radios, choosing "other" payment shows a text field
 * which has to be waited for and filled.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. chooses a radio in a group with nothing chosen, then another one: the first gets unticked
 * 3. changes the choice in a group which had a default
 * 4. chooses "other": waits for the text field to show up and types into it, then chooses
 *    something else: the field hides and is not sent anymore
 * 5. after every step asserts the form (getFormValues(), what the browser would submit) and html
 *    of #state (what javascript of the page registered), fails (exit code 1) when something is different
 * 6. asserts that a radio can't be unticked and that disabled radio is refused
 * 7. the tab is closed by runAutomation()
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { setChecked } from "./lib/setChecked.ts";
import { typeText } from "./lib/typeText.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example017_radio_click.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // group without a choice is not in the form, payment has its default
  const formStart = await getFormValues(tabId, "#form");

  console.log("form:", formStart);

  assert.deepStrictEqual(formStart, { payment: ["card"] }, "FormData of the form at the beginning");

  // ---- choose in a group with nothing chosen: radio is pointed by name of the group and its value
  const courier = await setChecked(tabId, '[name="delivery"][value="courier"]', true);

  console.log("delivery courier:", courier);

  assert.deepStrictEqual(courier, { method: "click", checked: true, changed: true }, "result of choosing courier");

  const formCourier = await getFormValues(tabId, "#form");

  console.log("form:", formCourier);

  assert.deepStrictEqual(formCourier, { delivery: ["courier"], payment: ["card"] }, "FormData of the form after choosing courier");

  const stateCourier = await getHtml(tabId, "state_courier", "#state");

  console.log("page:", stateCourier);

  assert.ok(stateCourier.includes('"delivery":"courier"'), `the page didn't register courier, #state is: ${stateCourier}`);

  // ---- choose another one of the group: the previous gets unticked by the browser
  await setChecked(tabId, '[name="delivery"][value="pickup"]', true);

  const formPickup = await getFormValues(tabId, "#form");

  console.log("form:", formPickup);

  assert.deepStrictEqual(formPickup, { delivery: ["pickup"], payment: ["card"] }, "FormData of the form after choosing pickup");

  const chosen = await waitForSelector(tabId, '[name="delivery"]:checked');

  assert.strictEqual(chosen.count, 1, "only one radio of the group is ticked");

  const statePickup = await getHtml(tabId, "state_pickup", "#state");

  assert.ok(statePickup.includes('"delivery":"pickup"'), `the page didn't register pickup, #state is: ${statePickup}`);

  // choosing what is chosen already does nothing
  const again = await setChecked(tabId, '[name="delivery"][value="pickup"]', true);

  assert.deepStrictEqual(again, { method: "click", checked: true, changed: false }, "result of choosing pickup again");

  // ---- "other" payment: the page shows a text field, it has to be waited for
  await setChecked(tabId, '[name="payment"][value="other"]', true);

  await waitForSelector(tabId, "#other_payment", { visible: true });

  await typeText(tabId, "#other_payment", "voucher");

  const formOther = await getFormValues(tabId, "#form");

  console.log("form:", formOther);

  assert.deepStrictEqual(
    formOther,
    { delivery: ["pickup"], payment: ["other"], other_payment: ["voucher"] },
    "FormData of the form after choosing other payment",
  );

  const stateOther = await getHtml(tabId, "state_other", "#state");

  console.log("page:", stateOther);

  assert.ok(
    stateOther.includes('{"delivery":"pickup","payment":"other","other":"voucher"}'),
    `the page didn't register other payment, #state is: ${stateOther}`,
  );

  // ---- choose something else: the field hides and is not sent anymore
  await setChecked(tabId, '[name="payment"][value="cash"]', true);

  await waitForSelector(tabId, "#other_payment", { gone: true, visible: true });

  const formCash = await getFormValues(tabId, "#form");

  console.log("form:", formCash);

  assert.deepStrictEqual(formCash, { delivery: ["pickup"], payment: ["cash"] }, "FormData of the form after choosing cash");

  const stateCash = await getHtml(tabId, "state_cash", "#state");

  console.log("page:", stateCash);

  assert.ok(
    stateCash.includes('{"delivery":"pickup","payment":"cash","other":""}'),
    `the page didn't register cash, #state is: ${stateCash}`,
  );

  // ---- what a user can't do, we can't either
  await assert.rejects(setChecked(tabId, '[name="payment"][value="cash"]', false), /radio can't be unticked/);

  await assert.rejects(setChecked(tabId, '[name="delivery"][value="drone"]', true), /the element is disabled/);

  console.log(`OK: choosing radio buttons with method "click" works on this page`);
});
