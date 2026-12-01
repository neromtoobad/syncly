# Olympix pre-audit submission: Syncly contracts

## 1. Summary

- **Project:** Syncly (SynclyVault, JobEscrow, InvoiceBook, PayVault, NairaDesk)
- **Date:** 2026-12-01
- **Review level:** max (Critical, High, Medium and Low), plus Slither static analysis and Foundry unit tests. Two review rounds were run (before and after the fixes).
- **Solidity compiler:** 0.8.26 (`contracts/foundry.toml`: `solc_version = "0.8.26"`, `evm_version = "cancun"`, optimizer on, 500 runs). The source pragma was `^0.8.26` before the review and is now locked to `0.8.26`.
- **Scope:** every production Solidity file in `contracts/src/`. Tests, mocks, scripts and dependencies are excluded. Nothing was deployed.
- **Important:** the contracts live on Arc mainnet (chain 5042) in their pre-review form. The fixed sources below are not the deployed bytecode. Any fix you want live needs a redeploy (or a new deployment) by you.

### Files reviewed

| File | SHA-256 before the review | SHA-256 after the fixes |
|---|---|---|
| `contracts/src/SynclyVault.sol` | `d67a71af89d5b0056ce5ebd88a1ab73084cbd2a89d1322fc29a4c9986a386ebd` | `6c25ce9fbcc00fe9580efbc16e116fee2f953de1c3d8d8d5e4f495c1bb26168e` |
| `contracts/src/JobEscrow.sol` | `36d4d32da23482d06d551796d9ba44e496f214586126cc10c166f91e3debac8a` | `2952a15bbfa029ac2d10c6ad8b82f88431535656714d9836b59d64a7fb359114` |
| `contracts/src/InvoiceBook.sol` | `2e0b69ea8c194b24fe3560eca82dc58ed760ef1995357b0f3214b5969b5ff7c4` | `83561332e00424a18bac581c826c199e129146e64b8c7452367a05d71d384bf4` |
| `contracts/src/PayVault.sol` | `377afa31a73614e5ef76bd6056f4f65c89a8ac53b7ad5d39be252ad2c883a7d3` | `7adec715fb6acbc9bdbd4a67c19e35c2c40a91d73b3ead6ce3a6c56b865c4ce5` |
| `contracts/src/NairaDesk.sol` | `300921cfc4cf311be2c5759354c2435df211e180ecab1ff0411715bc4b4252ae` | `6faf2ac4b5659ebc6c9d4e30c7871e8287fede2c0d6061f5de8417671801c8de` |

Files changed by this work: the five files above, `contracts/test/OlympixReview.t.sol` (new test file) and this document. No function signature changed.

### Behavior changes made by the fixes

1. `SynclyVault.promoToTools` now reverts with `NeedsCoSign` when the amount is above `maxMove`, like `move` (F-04).
2. `SynclyVault.move` out of the PROMO bucket now counts against `promoCapPerEpoch` and reverts with `OverPromoCap` past the cap (F-05). The server never moves money out of PROMO today, so production flows are unaffected.
3. All five constructors revert with `ZeroAddress` if a token, dependency, owner or role address is zero. `setOwner` (SynclyVault, InvoiceBook, NairaDesk) and `InvoiceBook.setFee` (fee recipient) also reject zero (F-12).
4. `JobEscrow.open` reverts with `BadJob` when the customer is the zero address or `deliverBy <= fundBy` (F-15). The server's quotes always set `deliverBy` after `fundBy`.
5. `NairaDesk.fund` reverts with `ZeroJob` for job id `bytes32(0)` (F-07).
6. `SynclyVault.topUp` reverts if USDC `approve` returns false (F-18).
7. `PayVault.deposit` credits the balance before pulling the tokens (F-17). Results are the same, and a failed pull still reverts everything.
8. New events: `CfoSet`, `EscrowSet`, `OwnerSet` (SynclyVault, also emitted once in the constructor) and `OperatorSet` (JobEscrow, also emitted once in the constructor) (F-14).
9. `JobEscrow.admin` and `PayVault.admin` are now `immutable` (F-22). Neither was ever reassigned, and both getters still work.
10. New custom errors (`ZeroAddress`, `ZeroJob`, `BadJob`) were added to the ABI. The pragma is locked to `0.8.26` (F-24).

## 2. Findings

Severity is my own rating after reading both reviews and Slither. Where the reviewers rated a finding differently, the description says so. Line numbers refer to the files after the fixes.

| ID | Severity | Source | Title | File and line | Status | Fix, or why it is still open |
|---|---|---|---|---|---|---|
| F-01 | High | Review | The operator (the CFO key) can drain the BOND bucket through a job it creates for itself | `JobEscrow.sol:85-95` (`open`), `JobEscrow.sol:167` (`refundLate`), `SynclyVault.sol:292` (`payBond`) | Open | The operator names itself customer, funds a zero-price quote, waits for the deadline and takes the bond. Closing it needs a bond that the owner, not the operator, authorizes. That is a design change. Functional review rated it Critical. |
| F-02 | High | Review | The CFO can open a new epoch at any time and reset its own weekly tool budget and promo cap | `SynclyVault.sol:197` (`openEpoch`) | Open | A minimum epoch length or owner approval changes how the CFO runs its weekly plan and re-plans. Needs your decision. |
| F-03 | Medium | Review | The owner can swap the escrow address and pay outstanding bonds to itself, which `ownerWithdraw` forbids. Swapping also strands jobs still open in the old escrow | `SynclyVault.sol:349` (`setEscrow`), `SynclyVault.sol:292` (`payBond`) | Open | Blocking `setEscrow` while bonds are outstanding would stop you replacing a compromised escrow, since bonds are almost always outstanding. Needs your decision. Reviewers rated it High and Critical. I rated it Medium because the owner is the trusted human Boss. |
| F-04 | Medium | Review | `promoToTools` ignored the `maxMove` limit that `move` enforces | `SynclyVault.sol:186` | Fixed | Added the same `maxMove` check. |
| F-05 | Medium | Review | `move(PROMO, ...)` bypassed the per-epoch promo accounting | `SynclyVault.sol:165-173` | Fixed | Money leaving PROMO through `move` is now counted against `promoCapPerEpoch`. Moves into PROMO are not counted. Both reviewers flagged it (Low and High). |
| F-06 | Medium | Review | Weekly (PayVault) and daily (NairaDesk) caps are fixed windows, so up to twice the cap can be spent across a window boundary. The comments call them "rolling" | `PayVault.sol:134-150` (`autopay`), `NairaDesk.sol:71-90` (`fund`) | Open | Rolling accounting changes how the caps behave. The alternative is to document them as fixed windows. Needs your decision. Functional review rated it High. |
| F-07 | Medium | Review | A zero job id let one naira payment reference fund two jobs | `NairaDesk.sol:71-74` | Fixed | `fund` rejects job id `bytes32(0)`. |
| F-08 | Medium | Review | If a customer cannot receive USDC (for example blocklisted), the late refund reverts. The price and the bond stay locked | `JobEscrow.sol:155-175` (`reject`, `refundLate`), `SynclyVault.sol:292` | Open | The real fix is claimable balances plus a way to change a blocked destination, which is a redesign. The zero-address part of this is closed by F-15. Functional review rated it Critical. |
| F-09 | Medium | Review | The admin can change the acceptance and revision windows (even to zero) for jobs that are already funded | `JobEscrow.sol:78-81` (`setWindows`) | Open | Snapshotting the windows per job changes the `Job` struct and the `jobs()` getter that NairaDesk and the server decode. Needs your decision. Functional review rated it High. |
| F-10 | Medium | Review | A booker that has been revoked can still cancel the invoices it booked | `InvoiceBook.sol:100-107` (`cancel`) | Open | Requiring the booker to still be authorized would stop a rotated server key from cancelling its older invoices. Needs your decision. Functional review rated it High. |
| F-11 | Medium | Review | Ownership transfers take effect at once, with no acceptance by the new owner | `SynclyVault.sol:354`, `InvoiceBook.sol:121`, `NairaDesk.sol:128` (`setOwner`) | Open | A two-step transfer adds functions and changes the hand-over flow your deploy scripts use. The zero-address case is closed under F-12. |
| F-12 | Low | Review and Slither | Missing zero-address validation in constructors and `setOwner` (19 Slither `missing-zero-check` results) | all five constructors, `SynclyVault.sol:354`, `InvoiceBook.sol:108,121`, `NairaDesk.sol:128` | Fixed | Zero is rejected in every constructor, in the three `setOwner` functions and for the InvoiceBook fee recipient. Role rotation setters are covered by F-13. |
| F-13 | Low | Review and Slither | The role setters `setCfo`, `setEscrow`, `setOperator`, `setAgent` (PayVault, NairaDesk) accept the zero address | `SynclyVault.sol:344,349`, `JobEscrow.sol:72`, `PayVault.sol:160`, `NairaDesk.sol:123` | Accepted risk | Setting a role to zero is how the owner can switch that role off in an emergency. Only the owner or admin can do it. |
| F-14 | Low | Review and Slither | Role rotations emitted no events | `SynclyVault.sol:344-358`, `JobEscrow.sol:72-76` | Fixed | Added `CfoSet`, `EscrowSet`, `OwnerSet` and `OperatorSet`, also emitted at deployment. |
| F-15 | Low | Review | `JobEscrow.open` accepted a zero customer and a delivery deadline not after the funding deadline | `JobEscrow.sol:85-95` | Fixed | `open` reverts with `BadJob` in both cases. |
| F-16 | Low | Review | The first caller of `PayVault.open` owns a business id, so an id can be squatted by front-running | `PayVault.sol:82-90` | Open | Binding the id to the caller changes the account key and the API your server uses. Functional review rated it Medium. |
| F-17 | Low | Slither | `PayVault.deposit` updated the balance after the external token call (`reentrancy-no-eth`, rated Medium by Slither) | `PayVault.sol:93-99` | Fixed | The balance is now updated before the token call. USDC has no transfer hooks, so this was a hardening change, not an exploitable bug. |
| F-18 | Low | Slither | `SynclyVault.topUp` ignored the return value of `approve` (`unused-return`, rated Medium by Slither) | `SynclyVault.sol:233` | Fixed | The return value is now checked. |
| F-19 | Low | Slither | `reentrancy-events`: events emitted after external calls (20 results) | many | False positive | Every external call goes to USDC, to the Gateway, or to Syncly's own contracts, none of which call back into these functions. State is written before the calls. Only event ordering is involved. |
| F-20 | Low | Slither | `timestamp`: logic that depends on `block.timestamp` (11 results) | `JobEscrow.sol`, `NairaDesk.sol:79`, `PayVault.sol:140` | Accepted risk | The deadlines are hours to days long, and a validator can move a timestamp by seconds only. |
| F-21 | Informational | Slither | `unused-return`: ignored fields when decoding `book.invoices()` and `escrow.jobs()` (2 results) | `PayVault.sol:171`, `NairaDesk.sol:75` | False positive | The unused fields are skipped on purpose in the tuple. |
| F-22 | Informational | Slither | `JobEscrow.admin` and `PayVault.admin` could be `immutable` | `JobEscrow.sol:30`, `PayVault.sol:27` | Fixed | Both are now `immutable`. |
| F-23 | Informational | Slither | Address parameters in some events are not indexed (6 results) | `InvoiceBook.sol:40-42`, `NairaDesk.sol:31-32`, `PayVault.sol:40` | Accepted risk | Indexing changes the event topics your server and indexers already read. |
| F-24 | Informational | Review | Floating pragma `^0.8.26` | line 2 of all five files | Fixed | Locked to `0.8.26`, the version the project compiles with. |
| F-25 | Informational | Review | `require(..., "string")` is used on token calls instead of custom errors | `SynclyVault.sol:233`, `JobEscrow.sol:103`, `NairaDesk.sol:87` and others | Accepted risk | Style and gas only. Changing the revert data could break tools that read it. |
| F-26 | Informational | Review | Some custom errors carry no values (limits, deadlines) | `OverEpochBudget`, `TooEarly`, `OverWeekCap`, `OverDayCap` | Accepted risk | Diagnostics only. Changing errors changes the ABI. |

Slither results: 66 before the fixes, 44 after. All 44 remaining results belong to F-13, F-19, F-20, F-21 and F-23.

## 3. Tests

**Command:** `cd contracts && forge test` (fuzz tests use Foundry's default of 256 runs).

**Result:** 5 test suites, **91 passed, 0 failed, 0 skipped**. Before any change the project had 52 tests, all passing, and all 52 still pass.

| Test file | Tests | Passed | Failed |
|---|---|---|---|
| `contracts/test/Syncly.t.sol` (existing) | 16 | 16 | 0 |
| `contracts/test/InvoiceBook.t.sol` (existing) | 14 | 14 | 0 |
| `contracts/test/PayVault.t.sol` (existing) | 12 | 12 | 0 |
| `contracts/test/NairaDesk.t.sol` (existing) | 10 | 10 | 0 |
| `contracts/test/OlympixReview.t.sol` (new, for this review) | 39 | 39 | 0 |

Static analysis command: `cd contracts && slither . --json /tmp/slither-output.json --filter-paths "node_modules|test"`.

Tests in `OlympixReview.t.sol` and the findings they cover. A test whose name ends in `_open` documents the current behavior of a finding that is still open. It passes today and has to be rewritten when you fix the finding.

| Finding | Tests |
|---|---|
| F-01 | `test_F01_operatorSelfDealingDrainsBond_open` |
| F-02 | `test_F02_cfoCanResetEpochBudget_open` |
| F-03 | `test_F03_setEscrowBypassesBondProtection_open` |
| F-04 | `test_F04_promoToTools_respectsMaxMove`, `testFuzz_F04_promoToTools_respectsMaxMove`, `test_F04_promoToTools_withinLimitsStillWorks` |
| F-05 | `test_F05_move_outOfPromoCountsAgainstCap`, `test_F05_promoToTools_sharesTheSameCounter`, `test_F05_move_intoPromoIsNotCounted`, `test_F05_newEpochResetsPromoCounter`, `testFuzz_F05_promoOutflowNeverExceedsCap` |
| F-06 | `test_F06_payVaultWeeklyCapIsAFixedWindow_open`, `test_F06_nairaDeskDailyCapIsAFixedWindow_open` |
| F-07 | `test_F07_fund_rejectsZeroJobId`, `test_F07_oneNairaPaymentCannotFundTwoJobs` |
| F-08 | `test_F08_blocklistedCustomerStrandsRefundAndBond_open` |
| F-09 | `test_F09_setWindowsAppliesToFundedJobs_open` |
| F-10 | `test_F10_revokedBookerCanStillCancel_open` |
| F-11 | `test_F11_ownershipTransferIsSingleStep_open` |
| F-12 | `test_F12_synclyVault_constructorRejectsZero`, `test_F12_jobEscrow_constructorRejectsZero`, `test_F12_invoiceBook_constructorAndSettersRejectZero`, `test_F12_payVault_constructorRejectsZero`, `test_F12_nairaDesk_constructorAndSetOwnerRejectZero`, `test_F12_synclyVault_setOwnerRejectsZero` |
| F-13 | `test_F13_roleSettersAllowZero_acceptedRisk` |
| F-14 | `test_F14_synclyVault_rotationsEmit`, `test_F14_jobEscrow_setOperatorEmits` |
| F-15 | `test_F15_open_rejectsZeroCustomer`, `test_F15_open_rejectsDeliveryNotAfterFunding`, `test_F15_open_validQuoteStillWorks` |
| F-16 | `test_F16_businessIdCanBeSquatted_open` |
| F-17 | `test_F17_deposit_failedTransferLeavesBalanceUntouched`, `test_F17_deposit_creditsExactlyWhatMoved`, `testFuzz_F17_deposit_booksMatchChain` |
| F-18 | `test_F18_topUp_revertsWhenApproveFails`, `test_F18_topUp_happyPathStillWorks` |
| F-22 | `test_F22_adminStillReadable`, `test_F22_adminCanStillRotateTheOperatorAndAgent` |
| F-24 | Covered by compilation under `solc 0.8.26` (no separate test) |
| F-19, F-20, F-21, F-23, F-25, F-26 | No test (false positives, accepted risks, informational) |

## 4. Open items

Nine findings are still open and need a decision from you. The rest are accepted risks or false positives that need no action unless you disagree.

**Open: needs your decision**

- **F-01 (High): the CFO key can drain the bond pool.** The CFO key also acts as the escrow operator. It can create a job that names itself as the customer, fund it for nothing, wait for the delivery deadline and collect the bond from the treasury. The loss is capped by what is in the BOND bucket (about 6 USDC by the CFO's own target), but it breaks the promise that the CFO has no path to send vault money out. Decide: should the owner (or a separate key) have to approve each bond? Or should the aggregate bond payout be capped by something the CFO cannot reset?
- **F-02 (High): the CFO can reset its own weekly budget.** `openEpoch` has no minimum length and no owner approval, so a compromised CFO key can refresh the 30 USDC weekly tool budget and the promo cap again and again. Decide: should an epoch last a fixed time (for example 7 days), with early resets needing the owner? This also affects how the CFO re-plans mid-week.
- **F-03 (Medium): replacing the escrow can bypass the bond protection.** `ownerWithdraw` refuses to touch money backing open bonds, but the owner can point the vault at a new escrow and pay those bonds out. Replacing the escrow also leaves jobs in the old escrow unable to settle. Decide: should `setEscrow` be blocked while bonds are outstanding (which makes escrow replacement hard in practice), or do you accept the owner holding this power?
- **F-06 (Medium): the "rolling" caps are really fixed windows.** Near a window boundary an agent can spend almost twice the weekly cap (PayVault) or daily cap (NairaDesk) within seconds. Decide: change the code to true rolling accounting, or change the comments and docs to say fixed window and accept it.
- **F-08 (Medium): a customer who cannot receive USDC locks their refund and the bond.** If a customer is blocklisted, the late refund fails and no other way out exists. Decide: do you want claimable refunds with an owner-approved change of destination? That is a redesign of how refunds are paid.
- **F-09 (Medium): the admin can shorten the review period of jobs that are already paid for.** Setting the acceptance window to zero lets anyone release a funded job a second after delivery. Decide: store the windows in each job when it is opened (this changes the job data that NairaDesk and your server read), or accept the admin's power.
- **F-10 (Medium): a revoked booker can still cancel its invoices.** If the booking key is compromised, revoking it does not stop it cancelling unpaid invoices. Decide: should cancellation require the booker to still be authorized? Then a rotated key could no longer cancel older invoices, and only the owner could.
- **F-11 (Medium): ownership moves in one step.** A typo sends control of the vault, invoice book or desk to an address nobody controls. Zero is now rejected. Decide: do you want a two-step transfer (the new owner must accept)? Your deploy and hand-over scripts would need updating.
- **F-16 (Low): anyone can claim an unused business id in PayVault.** Someone watching the mempool can open an account under an id before its real owner. A deposit made to an id without checking its owner would go to the wrong person. Decide: bind ids to the caller, or have your app always check `accounts(id).owner` before accepting a deposit.

**Accepted risks and false positives (no action needed unless you disagree)**

- **F-13:** role setters can be set to zero on purpose, as an emergency off switch. Only the owner or admin can do it.
- **F-19, F-21:** Slither results that are not issues here (events after calls to trusted contracts; fields skipped on purpose).
- **F-20:** timestamps are used for deadlines of hours or days.
- **F-23, F-25, F-26:** event indexing, string revert reasons and error parameters. Changing them would change the ABI and the logs your server reads, with no security gain.

**Before you submit:** the patched sources do not match the bytecode on Arc mainnet. If the auditor will review deployed code, tell them which findings were fixed in source but not yet redeployed. The "_open" tests assert today's behavior, so rewrite them when you fix those findings. This review is best-effort and does not replace the third-party audit.

## 5. Audit Provenance

Two review rounds were run. Round 1 was run on the original code. Round 2 was run after the fixes. The rows are copied exactly from the reviewers' reports.

**Round 1 (before the fixes)**

| Subagent | Dispatched | Files audited | Corpus rules cited |
|---|---|---|---|
| solidity-auditor | yes | 5 | inconsistent-authorization-requirements-across-function-paths, no-corpus-rule, revoked-authorization-bypass, instant-critical-parameter-change-without-delay-or-timelock, single-step-ownership-transfer-vulnerability, inconsistent-input-validation-across-related-functions, missing-zero-address-validation-for-critical-parameters, emit-events-access-control |

| Subagent | Dispatched | Files audited | Corpus rules cited |
|---|---|---|---|
| functional-auditor | yes | 5 | — |

**Round 2 (after the fixes)**

| Subagent | Dispatched | Files audited | Corpus rules cited |
|---|---|---|---|
| solidity-auditor | yes | 5 | no-corpus-rule, configuration-setting-without-prerequisites-validation, instant-critical-parameter-change-without-delay-or-timelock, revoked-authorization-bypass, single-step-ownership-transfer-vulnerability, replace-require-strings-with-custom-errors, missing-zero-address-validation-for-critical-parameters, inaccurate-or-outdated-documentation-comments, custom-error-context-parameters |

| Subagent | Dispatched | Files audited | Corpus rules cited |
|---|---|---|---|
| functional-auditor | yes | 5 | — |
