// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {SynclyVault, IERC20, IGatewayWallet} from "../src/SynclyVault.sol";
import {JobEscrow} from "../src/JobEscrow.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {PayVault} from "../src/PayVault.sol";
import {NairaDesk} from "../src/NairaDesk.sol";
import {MockUSDC, MockGateway} from "./Syncly.t.sol";

/// Tests for the pre-audit security review. Every test name carries the finding ID (F-xx) it covers.
/// Tests for FIXED findings assert the new, safe behavior. Tests whose name ends in `_open` document the
/// CURRENT behavior of a finding that is still OPEN (a decision is needed): they pass today, and
/// they must be rewritten when the finding is fixed.

interface Cheats {
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function expectRevert(bytes4) external;
    function expectRevert(bytes calldata) external;
    function expectRevert() external;
    function expectEmit(bool, bool, bool, bool) external;
}

/// USDC-like token whose transfers revert for a blocklisted address (as Circle's USDC does).
contract BlockableUSDC {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => bool) public blocked;

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
    }

    function setBlocked(address a, bool b) external {
        blocked[a] = b;
    }

    function transfer(address to, uint256 v) external returns (bool) {
        require(!blocked[to] && !blocked[msg.sender], "blocked");
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
        return true;
    }

    function approve(address s, uint256 v) external returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function transferFrom(address f, address t, uint256 v) external returns (bool) {
        require(!blocked[t] && !blocked[f], "blocked");
        allowance[f][msg.sender] -= v;
        balanceOf[f] -= v;
        balanceOf[t] += v;
        return true;
    }
}

/// Token whose approve reports failure (returns false instead of reverting).
contract NoApproveUSDC {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
    }

    function transfer(address to, uint256 v) external returns (bool) {
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
        return true;
    }

    function approve(address, uint256) external pure returns (bool) {
        return false;
    }

    function transferFrom(address f, address t, uint256 v) external returns (bool) {
        balanceOf[f] -= v;
        balanceOf[t] += v;
        return true;
    }
}

contract OlympixReviewTest {
    Cheats constant vm = Cheats(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 constant U = 1e6;

    event CfoSet(address indexed previous, address indexed current);
    event EscrowSet(address indexed previous, address indexed current);
    event OwnerSet(address indexed previous, address indexed current);
    event OperatorSet(address indexed previous, address indexed current);

    MockUSDC usdc;
    MockGateway gw;
    SynclyVault vault;
    JobEscrow esc;
    InvoiceBook book;
    PayVault pv;
    NairaDesk desk;

    address boss = address(0xB055);
    address cfo = address(0xCF0); // vault CFO, escrow operator, desk agent, pay-vault agent, invoice booker
    address agent = address(0xA6E);
    address someone = address(0xC0FFEE);
    address attacker = address(0xA77);
    address fees = address(0xFA17);
    address supplier = address(0x5099);
    address bizOwner = address(0x0A11CE);

    SynclyVault.Bucket constant OPERATING = SynclyVault.Bucket.OPERATING;
    SynclyVault.Bucket constant TOOLS = SynclyVault.Bucket.TOOLS;
    SynclyVault.Bucket constant BOND = SynclyVault.Bucket.BOND;
    SynclyVault.Bucket constant PROMO = SynclyVault.Bucket.PROMO;

    function setUp() public {
        usdc = new MockUSDC();
        gw = new MockGateway(usdc);
        vault = new SynclyVault(IERC20(address(usdc)), IGatewayWallet(address(gw)), boss, cfo);
        esc = new JobEscrow(IERC20(address(usdc)), vault, cfo, boss);
        vm.startPrank(boss);
        vault.setEscrow(address(esc));
        vault.setPolicy({reserveFloor_: 1 * U, maxMove_: 3 * U, epochToolBudget_: 2 * U, promoCap_: 1 * U});
        vault.hire(agent);
        vm.stopPrank();
        usdc.mint(address(vault), 20 * U);
        vault.sync();
        vm.startPrank(cfo);
        vault.move(OPERATING, BOND, 3 * U, "bond pool");
        vault.move(OPERATING, TOOLS, 3 * U, "tools");
        vault.move(OPERATING, PROMO, 2 * U, "promo");
        vm.stopPrank();
        book = new InvoiceBook(IERC20(address(usdc)), boss, fees, 50, cfo);
        pv = new PayVault(IERC20(address(usdc)), book, cfo, boss);
        desk = new NairaDesk(IERC20(address(usdc)), esc, cfo, boss, uint96(5 * U), uint96(8 * U));
        usdc.mint(address(desk), 40 * U);
    }

    // ---------------------------------------------------------------- helpers

    function _open(bytes32 id, address customer, uint96 price, uint96 bond, uint64 fundBy, uint64 deliverBy) internal {
        vm.prank(cfo);
        esc.open(id, customer, price, bond, keccak256("spec"), fundBy, deliverBy);
    }

    function _state(bytes32 id) internal view returns (JobEscrow.State s) {
        (,,,,,,, s,,) = esc.jobs(id);
    }

    function _bill(bytes32 id, address payee, uint256 amount) internal {
        vm.prank(cfo);
        book.book(id, payee, amount, 0, keccak256(abi.encode(id)));
    }

    // ================================================================ F-04  promoToTools bypasses maxMove (Fixed)

    function test_F04_promoToTools_respectsMaxMove() public {
        vm.prank(boss);
        vault.setPolicy(1 * U, 3 * U, 2 * U, 10 * U); // promo cap above maxMove, so only maxMove can stop it
        vm.prank(cfo);
        vm.expectRevert(SynclyVault.NeedsCoSign.selector);
        vault.promoToTools(3 * U + 1, "big");
    }

    function testFuzz_F04_promoToTools_respectsMaxMove(uint256 over) public {
        over = 1 + (over % 1e12);
        vm.prank(boss);
        vault.setPolicy(1 * U, 3 * U, 2 * U, type(uint128).max);
        vm.prank(cfo);
        vm.expectRevert(SynclyVault.NeedsCoSign.selector);
        vault.promoToTools(3 * U + over, "big");
    }

    function test_F04_promoToTools_withinLimitsStillWorks() public {
        vm.prank(cfo);
        vault.promoToTools(8e5, "free job");
        require(vault.bucket(uint256(PROMO)) == 2 * U - 8e5, "promo spent");
        require(vault.epochPromo() == 8e5, "counted");
    }

    // ================================================================ F-05  move(PROMO, ...) bypasses the promo cap (Fixed)

    function test_F05_move_outOfPromoCountsAgainstCap() public {
        vm.startPrank(cfo);
        vault.move(PROMO, TOOLS, 6e5, "a");
        vm.expectRevert(SynclyVault.OverPromoCap.selector);
        vault.move(PROMO, TOOLS, 5e5, "b");
        vm.stopPrank();
        require(vault.epochPromo() == 6e5, "only the first move counted");
    }

    function test_F05_promoToTools_sharesTheSameCounter() public {
        vm.startPrank(cfo);
        vault.move(PROMO, OPERATING, 6e5, "a");
        vm.expectRevert(SynclyVault.OverPromoCap.selector);
        vault.promoToTools(5e5, "b");
        vm.stopPrank();
    }

    function test_F05_move_intoPromoIsNotCounted() public {
        vm.prank(cfo);
        vault.move(OPERATING, PROMO, 1 * U, "top up promo");
        require(vault.epochPromo() == 0, "inflow is not spend");
    }

    function test_F05_newEpochResetsPromoCounter() public {
        vm.startPrank(cfo);
        vault.move(PROMO, TOOLS, 1 * U, "a");
        vault.openEpoch("next");
        vault.move(PROMO, TOOLS, 1 * U, "b");
        vm.stopPrank();
        require(vault.epochPromo() == 1 * U, "fresh epoch");
    }

    function testFuzz_F05_promoOutflowNeverExceedsCap(uint256 a, uint256 b) public {
        a = a % (3 * U + 1);
        b = b % (3 * U + 1);
        uint256 before = vault.bucket(uint256(PROMO));
        vm.startPrank(cfo);
        try vault.move(PROMO, TOOLS, a, "a") {} catch {}
        try vault.move(PROMO, OPERATING, b, "b") {} catch {}
        try vault.promoToTools(b, "c") {} catch {}
        vm.stopPrank();
        require(before - vault.bucket(uint256(PROMO)) <= vault.promoCapPerEpoch(), "promo outflow above the epoch cap");
    }

    // ================================================================ F-07  NairaDesk zero job id (Fixed)

    function test_F07_fund_rejectsZeroJobId() public {
        vm.prank(cfo);
        vm.expectRevert(NairaDesk.ZeroJob.selector);
        desk.fund(bytes32(0), keccak256("chk_1"));
    }

    function test_F07_oneNairaPaymentCannotFundTwoJobs() public {
        uint64 t = uint64(block.timestamp);
        _open("j1", address(desk), uint96(2 * U), uint96(5e5), t + 2 hours, t + 1 days);
        _open("j2", address(desk), uint96(2 * U), uint96(5e5), t + 2 hours, t + 1 days);
        vm.startPrank(cfo);
        desk.fund("j1", keccak256("chk_1"));
        vm.expectRevert(NairaDesk.AlreadyPaid.selector);
        desk.fund("j2", keccak256("chk_1"));
        vm.stopPrank();
    }

    // ================================================================ F-12  zero-address validation (Fixed)

    function test_F12_synclyVault_constructorRejectsZero() public {
        IERC20 u = IERC20(address(usdc));
        IGatewayWallet g = IGatewayWallet(address(gw));
        vm.expectRevert(SynclyVault.ZeroAddress.selector);
        new SynclyVault(IERC20(address(0)), g, boss, cfo);
        vm.expectRevert(SynclyVault.ZeroAddress.selector);
        new SynclyVault(u, IGatewayWallet(address(0)), boss, cfo);
        vm.expectRevert(SynclyVault.ZeroAddress.selector);
        new SynclyVault(u, g, address(0), cfo);
        vm.expectRevert(SynclyVault.ZeroAddress.selector);
        new SynclyVault(u, g, boss, address(0));
    }

    function test_F12_jobEscrow_constructorRejectsZero() public {
        IERC20 u = IERC20(address(usdc));
        vm.expectRevert(JobEscrow.ZeroAddress.selector);
        new JobEscrow(IERC20(address(0)), vault, cfo, boss);
        vm.expectRevert(JobEscrow.ZeroAddress.selector);
        new JobEscrow(u, SynclyVault(address(0)), cfo, boss);
        vm.expectRevert(JobEscrow.ZeroAddress.selector);
        new JobEscrow(u, vault, address(0), boss);
        vm.expectRevert(JobEscrow.ZeroAddress.selector);
        new JobEscrow(u, vault, cfo, address(0));
    }

    function test_F12_invoiceBook_constructorAndSettersRejectZero() public {
        IERC20 u = IERC20(address(usdc));
        vm.expectRevert(InvoiceBook.ZeroAddress.selector);
        new InvoiceBook(IERC20(address(0)), boss, fees, 50, cfo);
        vm.expectRevert(InvoiceBook.ZeroAddress.selector);
        new InvoiceBook(u, address(0), fees, 50, cfo);
        vm.expectRevert(InvoiceBook.ZeroAddress.selector);
        new InvoiceBook(u, boss, address(0), 50, cfo);
        vm.expectRevert(InvoiceBook.ZeroAddress.selector);
        new InvoiceBook(u, boss, fees, 50, address(0));
        vm.prank(boss);
        vm.expectRevert(InvoiceBook.ZeroAddress.selector);
        book.setFee(50, address(0));
        vm.prank(boss);
        vm.expectRevert(InvoiceBook.ZeroAddress.selector);
        book.setOwner(address(0));
    }

    function test_F12_payVault_constructorRejectsZero() public {
        IERC20 u = IERC20(address(usdc));
        vm.expectRevert(PayVault.ZeroAddress.selector);
        new PayVault(IERC20(address(0)), book, cfo, boss);
        vm.expectRevert(PayVault.ZeroAddress.selector);
        new PayVault(u, InvoiceBook(address(0)), cfo, boss);
        vm.expectRevert(PayVault.ZeroAddress.selector);
        new PayVault(u, book, address(0), boss);
        vm.expectRevert(PayVault.ZeroAddress.selector);
        new PayVault(u, book, cfo, address(0));
    }

    function test_F12_nairaDesk_constructorAndSetOwnerRejectZero() public {
        IERC20 u = IERC20(address(usdc));
        vm.expectRevert(NairaDesk.ZeroAddress.selector);
        new NairaDesk(IERC20(address(0)), esc, cfo, boss, uint96(U), uint96(U));
        vm.expectRevert(NairaDesk.ZeroAddress.selector);
        new NairaDesk(u, JobEscrow(address(0)), cfo, boss, uint96(U), uint96(U));
        vm.expectRevert(NairaDesk.ZeroAddress.selector);
        new NairaDesk(u, esc, address(0), boss, uint96(U), uint96(U));
        vm.expectRevert(NairaDesk.ZeroAddress.selector);
        new NairaDesk(u, esc, cfo, address(0), uint96(U), uint96(U));
        vm.prank(boss);
        vm.expectRevert(NairaDesk.ZeroAddress.selector);
        desk.setOwner(address(0));
    }

    function test_F12_synclyVault_setOwnerRejectsZero() public {
        vm.prank(boss);
        vm.expectRevert(SynclyVault.ZeroAddress.selector);
        vault.setOwner(address(0));
        require(vault.owner() == boss, "owner unchanged");
    }

    // ================================================================ F-13  role setters may be zeroed on purpose (Accepted risk)

    function test_F13_roleSettersAllowZero_acceptedRisk() public {
        vm.startPrank(boss);
        vault.setCfo(address(0)); // kill-switch: freezes every CFO action
        vault.setEscrow(address(0));
        esc.setOperator(address(0));
        pv.setAgent(address(0));
        vm.stopPrank();
        require(vault.cfo() == address(0) && vault.escrow() == address(0), "vault roles cleared");
        require(esc.operator() == address(0) && pv.agent() == address(0), "other roles cleared");
    }

    // ================================================================ F-14  role rotations emit events (Fixed)

    function test_F14_synclyVault_rotationsEmit() public {
        vm.expectEmit(true, true, false, false);
        emit CfoSet(cfo, address(0xC2));
        vm.prank(boss);
        vault.setCfo(address(0xC2));

        vm.expectEmit(true, true, false, false);
        emit EscrowSet(address(esc), address(0xE5));
        vm.prank(boss);
        vault.setEscrow(address(0xE5));

        vm.expectEmit(true, true, false, false);
        emit OwnerSet(boss, address(0xB2));
        vm.prank(boss);
        vault.setOwner(address(0xB2));
    }

    function test_F14_jobEscrow_setOperatorEmits() public {
        vm.expectEmit(true, true, false, false);
        emit OperatorSet(cfo, address(0x0B2));
        vm.prank(boss);
        esc.setOperator(address(0x0B2));
    }

    // ================================================================ F-15  JobEscrow.open validation (Fixed)

    function test_F15_open_rejectsZeroCustomer() public {
        uint64 t = uint64(block.timestamp);
        vm.prank(cfo);
        vm.expectRevert(JobEscrow.BadJob.selector);
        esc.open("z", address(0), uint96(U), uint96(1e5), keccak256("s"), t + 1 hours, t + 1 days);
    }

    function test_F15_open_rejectsDeliveryNotAfterFunding() public {
        uint64 t = uint64(block.timestamp);
        vm.prank(cfo);
        vm.expectRevert(JobEscrow.BadJob.selector);
        esc.open("d1", someone, uint96(U), uint96(1e5), keccak256("s"), t + 1 days, t + 1 hours);
        vm.prank(cfo);
        vm.expectRevert(JobEscrow.BadJob.selector);
        esc.open("d2", someone, uint96(U), uint96(1e5), keccak256("s"), t + 1 days, t + 1 days);
        require(vault.bondsOutstanding() == 0, "no bond locked by a rejected quote");
    }

    function test_F15_open_validQuoteStillWorks() public {
        uint64 t = uint64(block.timestamp);
        _open("ok", someone, uint96(U), uint96(1e5), t + 1 hours, t + 1 days);
        require(_state("ok") == JobEscrow.State.Open, "open");
        require(vault.bondsOutstanding() == 1e5, "bond locked");
    }

    // ================================================================ F-17  PayVault.deposit effects before interaction (Fixed)

    function test_F17_deposit_failedTransferLeavesBalanceUntouched() public {
        address[] memory none = new address[](0);
        vm.prank(bizOwner);
        pv.open("biz", uint96(50 * U), uint96(80 * U), none);
        usdc.mint(bizOwner, 100 * U); // but no approval
        vm.prank(bizOwner);
        vm.expectRevert();
        pv.deposit("biz", uint96(10 * U));
        (, uint96 bal,,,,) = pv.accounts("biz");
        require(bal == 0, "no phantom balance");
    }

    function test_F17_deposit_creditsExactlyWhatMoved() public {
        address[] memory none = new address[](0);
        vm.prank(bizOwner);
        pv.open("biz", uint96(50 * U), uint96(80 * U), none);
        usdc.mint(bizOwner, 100 * U);
        vm.prank(bizOwner);
        usdc.approve(address(pv), 100 * U);
        vm.prank(bizOwner);
        pv.deposit("biz", uint96(30 * U));
        (, uint96 bal,,,,) = pv.accounts("biz");
        require(bal == 30 * U && usdc.balanceOf(address(pv)) == 30 * U, "books == chain");
    }

    function testFuzz_F17_deposit_booksMatchChain(uint96 amount) public {
        amount = uint96(uint256(amount) % (1_000 * U));
        address[] memory none = new address[](0);
        vm.prank(bizOwner);
        pv.open("biz", uint96(50 * U), uint96(80 * U), none);
        usdc.mint(bizOwner, 1_000 * U);
        vm.prank(bizOwner);
        usdc.approve(address(pv), 1_000 * U);
        vm.prank(bizOwner);
        pv.deposit("biz", amount);
        (, uint96 bal,,,,) = pv.accounts("biz");
        require(bal == amount && usdc.balanceOf(address(pv)) == amount, "books == chain");
    }

    // ================================================================ F-18  topUp checks the approve result (Fixed)

    function test_F18_topUp_revertsWhenApproveFails() public {
        NoApproveUSDC bad = new NoApproveUSDC();
        SynclyVault v = new SynclyVault(IERC20(address(bad)), IGatewayWallet(address(0x6A7E)), boss, cfo);
        vm.startPrank(boss);
        v.setPolicy(0, 5 * U, 5 * U, 1 * U);
        v.hire(agent);
        vm.stopPrank();
        bad.mint(address(v), 3 * U);
        v.sync();
        vm.startPrank(cfo);
        v.move(OPERATING, TOOLS, 3 * U, "tools");
        v.setAllowance(agent, uint128(1 * U));
        vm.expectRevert(bytes("approve"));
        v.topUp(agent, 1 * U, "x");
        vm.stopPrank();
        require(v.bucket(uint256(TOOLS)) == 3 * U, "nothing left the bucket");
    }

    function test_F18_topUp_happyPathStillWorks() public {
        vm.startPrank(cfo);
        vault.setAllowance(agent, uint128(1 * U));
        vault.topUp(agent, 1 * U, "x");
        vm.stopPrank();
        require(gw.balanceFor(agent) == 1 * U, "agent funded in Gateway");
    }

    // ================================================================ F-22  admin is immutable (Fixed)

    function test_F22_adminStillReadable() public view {
        require(esc.admin() == boss, "escrow admin");
        require(pv.admin() == boss, "pay vault admin");
    }

    function test_F22_adminCanStillRotateTheOperatorAndAgent() public {
        vm.prank(boss);
        esc.setOperator(address(0x0B2));
        vm.prank(boss);
        pv.setAgent(address(0xC3));
        require(esc.operator() == address(0x0B2) && pv.agent() == address(0xC3), "rotated by admin");
        vm.prank(attacker);
        vm.expectRevert(JobEscrow.NotAdmin.selector);
        esc.setOperator(attacker);
        vm.prank(attacker);
        vm.expectRevert(PayVault.NotAdmin.selector);
        pv.setAgent(attacker);
    }

    // ================================================================ OPEN findings: current behavior, pending your decision

    /// F-01 (Open): the operator key (the CFO) opens a job naming itself as customer, funds it with a zero price and
    /// takes the bond through `refundLate`. Bounded only by the BOND bucket.
    function test_F01_operatorSelfDealingDrainsBond_open() public {
        uint256 bond0 = vault.bucket(uint256(BOND));
        uint64 t = uint64(block.timestamp);
        _open("self", cfo, 0, uint96(3 * U), t + 1 hours, t + 2 hours);
        vm.prank(cfo);
        esc.fund("self");
        vm.warp(t + 3 hours);
        esc.refundLate("self");
        require(usdc.balanceOf(cfo) == 3 * U, "operator received the bond");
        require(vault.bucket(uint256(BOND)) == bond0 - 3 * U, "BOND bucket drained");
    }

    /// F-02 (Open): the CFO can open a new epoch at any time and so reuse the weekly tool budget.
    function test_F02_cfoCanResetEpochBudget_open() public {
        vm.startPrank(cfo);
        vault.setAllowance(agent, uint128(2 * U)); // the whole 2 USDC budget
        vault.topUp(agent, 2 * U, "a");
        vault.openEpoch("again"); // no minimum duration, no owner approval
        vault.setAllowance(agent, uint128(2 * U));
        vault.topUp(agent, 1 * U, "b");
        vm.stopPrank();
        require(gw.balanceFor(agent) == 3 * U, "more than the 2 USDC epoch budget left in one block");
        require(gw.balanceFor(agent) > vault.epochToolBudget(), "budget exceeded");
    }

    /// F-03 (Open): the owner can swap the escrow for its own address and `payBond` an outstanding bond to itself.
    function test_F03_setEscrowBypassesBondProtection_open() public {
        uint64 t = uint64(block.timestamp);
        _open("j", someone, uint96(2 * U), uint96(6e5), t + 1 hours, t + 1 days);
        vm.prank(boss);
        vm.expectRevert(SynclyVault.BondCoverage.selector);
        vault.ownerWithdraw(BOND, boss, 3 * U); // the direct route is closed ...
        vm.prank(boss);
        vault.setEscrow(attacker);
        vm.prank(attacker);
        vault.payBond("j", attacker); // ... the escrow route is not
        require(usdc.balanceOf(attacker) == 6e5, "bond taken");
    }

    /// F-06 (Open): fixed windows allow almost twice the weekly cap around a window boundary (PayVault).
    function test_F06_payVaultWeeklyCapIsAFixedWindow_open() public {
        address[] memory payees = new address[](1);
        payees[0] = supplier;
        uint256 t0 = block.timestamp;
        vm.prank(bizOwner);
        pv.open("biz", uint96(50 * U), uint96(80 * U), payees);
        usdc.mint(bizOwner, 300 * U);
        vm.prank(bizOwner);
        usdc.approve(address(pv), 300 * U);
        vm.prank(bizOwner);
        pv.deposit("biz", uint96(300 * U));
        _bill("b1", supplier, 50 * U);
        _bill("b2", supplier, 30 * U);
        _bill("b3", supplier, 50 * U);
        _bill("b4", supplier, 30 * U);

        vm.warp(t0 + 7 days - 1);
        vm.startPrank(cfo);
        pv.autopay("biz", "b1");
        pv.autopay("biz", "b2");
        vm.expectRevert(PayVault.OverWeekCap.selector); // inside the window the cap holds
        pv.autopay("biz", "b3");
        vm.stopPrank();

        vm.warp(t0 + 7 days); // one second later the counter resets
        vm.startPrank(cfo);
        pv.autopay("biz", "b3");
        pv.autopay("biz", "b4");
        vm.stopPrank();
        (, uint96 bal,,,,) = pv.accounts("biz");
        require(bal == 300 * U - 160 * U, "160 USDC paid in two seconds against an 80 USDC weekly cap");
    }

    /// F-06 (Open): same for the NairaDesk daily cap.
    function test_F06_nairaDeskDailyCapIsAFixedWindow_open() public {
        uint256 t0 = block.timestamp; // the desk's dayStart
        uint64 fundBy = uint64(t0 + 3 days);
        uint64 deliverBy = uint64(t0 + 4 days);
        _open("n1", address(desk), uint96(5 * U), uint96(5e5), fundBy, deliverBy);
        _open("n2", address(desk), uint96(3 * U), uint96(5e5), fundBy, deliverBy);
        _open("n3", address(desk), uint96(5 * U), uint96(5e5), fundBy, deliverBy);
        _open("n4", address(desk), uint96(3 * U), uint96(5e5), fundBy, deliverBy);

        vm.warp(t0 + 1 days - 1);
        vm.startPrank(cfo);
        desk.fund("n1", keccak256("c1"));
        desk.fund("n2", keccak256("c2"));
        vm.expectRevert(NairaDesk.OverDayCap.selector); // inside the window the cap holds
        desk.fund("n3", keccak256("c3"));
        vm.stopPrank();

        vm.warp(t0 + 1 days);
        vm.startPrank(cfo);
        desk.fund("n3", keccak256("c3"));
        desk.fund("n4", keccak256("c4"));
        vm.stopPrank();
        require(usdc.balanceOf(address(esc)) == 16 * U, "16 USDC funded in two seconds against an 8 USDC daily cap");
    }

    /// F-08 (Open): if the customer cannot receive USDC (blocklisted), the late refund reverts and the money and
    /// the bond stay locked; the operator can no longer submit after the deadline.
    function test_F08_blocklistedCustomerStrandsRefundAndBond_open() public {
        BlockableUSDC bu = new BlockableUSDC();
        SynclyVault v = new SynclyVault(IERC20(address(bu)), IGatewayWallet(address(0x6A7E)), boss, cfo);
        JobEscrow e = new JobEscrow(IERC20(address(bu)), v, cfo, boss);
        vm.startPrank(boss);
        v.setEscrow(address(e));
        v.setPolicy(0, 5 * U, 1 * U, 1 * U);
        vm.stopPrank();
        bu.mint(address(v), 5 * U);
        v.sync();
        vm.prank(cfo);
        v.move(OPERATING, BOND, 3 * U, "bond pool");

        uint64 t = uint64(block.timestamp);
        vm.prank(cfo);
        e.open("j", someone, uint96(2 * U), uint96(5e5), keccak256("s"), t + 1 hours, t + 1 days);
        bu.mint(someone, 2 * U);
        vm.prank(someone);
        bu.approve(address(e), 2 * U);
        vm.prank(someone);
        e.fund("j");
        bu.setBlocked(someone, true);
        vm.warp(t + 2 days);

        vm.expectRevert();
        e.refundLate("j");
        vm.prank(cfo);
        vm.expectRevert(JobEscrow.TooLate.selector);
        e.submit("j", keccak256("late"));
        require(bu.balanceOf(address(e)) == 2 * U, "price still locked");
        require(v.bondsOutstanding() == 5e5, "bond still locked");
    }

    /// F-09 (Open): the admin can zero the acceptance window and so release a funded job immediately.
    function test_F09_setWindowsAppliesToFundedJobs_open() public {
        uint64 t = uint64(block.timestamp);
        _open("j", someone, uint96(2 * U), uint96(5e5), t + 1 hours, t + 1 days);
        usdc.mint(someone, 2 * U);
        vm.prank(someone);
        usdc.approve(address(esc), 2 * U);
        vm.prank(someone);
        esc.fund("j");
        vm.prank(boss);
        esc.setWindows(0, 0);
        vm.prank(cfo);
        esc.submit("j", keccak256("work"));
        vm.warp(t + 1);
        esc.autoRelease("j"); // anyone, one second after delivery: the customer had no time to react
        require(_state("j") == JobEscrow.State.Accepted, "released");
    }

    /// F-10 (Open): a revoked booker can still cancel the invoices it booked.
    function test_F10_revokedBookerCanStillCancel_open() public {
        _bill("inv1", supplier, 10 * U);
        vm.prank(boss);
        book.setBooker(cfo, false);
        vm.prank(cfo);
        book.cancel("inv1");
        (,,,,,, bool cancelled,) = book.invoices("inv1");
        require(cancelled, "cancelled by a revoked booker");
    }

    /// F-11 (Open): ownership moves in one step, with no acceptance by the new owner.
    function test_F11_ownershipTransferIsSingleStep_open() public {
        vm.prank(boss);
        vault.setOwner(address(0xDEAD)); // an address nobody may control
        require(vault.owner() == address(0xDEAD), "ownership already moved");
        vm.prank(boss);
        vm.expectRevert(SynclyVault.NotOwner.selector);
        vault.setPolicy(0, 0, 0, 0); // and the old owner is locked out
    }

    /// F-16 (Open): whoever calls `open` first for a business id owns it.
    function test_F16_businessIdCanBeSquatted_open() public {
        address[] memory none = new address[](0);
        vm.prank(attacker);
        pv.open("biz_kemi", uint96(1), uint96(1), none);
        vm.prank(bizOwner);
        vm.expectRevert(PayVault.Exists.selector);
        pv.open("biz_kemi", uint96(50 * U), uint96(80 * U), none);
        (address o,,,,,) = pv.accounts("biz_kemi");
        require(o == attacker, "the squatter owns the account");
    }
}
