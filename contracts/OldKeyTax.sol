// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/// X Layer's record of which accounts have switched off ECDSA signing.
interface IEoaPolicy {
    function isEoaSignDisabled(address account) external view returns (bool);
}

/// @title Old Key Tax
/// @notice A coin creator sends part of the coin's fees here. Each day a public list gives every
/// holder a share. When a holder claims, the contract asks X Layer's EoaPolicy whether that
/// wallet has switched off its old (ECDSA) key. Upgraded wallets get their full share plus a
/// bonus. Old-key wallets get half; the other half goes to the bonus pot, which is paid only to
/// upgraded wallets, at most one seventh of it per day. Nobody deposits anything.
/// Daily lists are approved only by a post-quantum SLH-DSA-SHA2-128s signature, checked by
/// X Layer's verifier precompile. No ECDSA key can post a list.
contract OldKeyTax {
    /// X Layer's SLH-DSA-SHA2-128s verifier: input pk(32) || msg(32) || sig(7856), returns 1 if valid.
    address public constant SLH_DSA_VERIFIER = 0x786C617965720000000000000000000000000101;
    uint256 internal constant SLH_DSA_SIG_LEN = 7856;
    bytes32 internal constant DAY_TAG = keccak256("OldKeyTax.day");
    bytes32 internal constant ROTATE_TAG = keccak256("OldKeyTax.rotate");

    uint256 public constant CUT_BPS = 300; // 3% of funding keeps the service running
    uint256 public constant BONUS_RELEASE_DIVISOR = 7; // a day's list may pay out at most 1/7 of the bonus pot
    uint256 public constant CLAIM_WINDOW = 7 days; // unclaimed amounts then go to the bonus pot

    IEoaPolicy public immutable policy;
    address public owner;
    bytes32 public pqKey; // SLH-DSA public key that approves daily lists
    uint64 public pqNonce;
    uint256 public cutOwed;

    struct Pool {
        uint256 open; // funded, not yet given out in a daily list
        uint256 bonus; // forfeited halves and expired claims, for upgraded wallets only
        uint256 funded; // lifetime funding after the cut
        uint32 lastDay;
    }

    struct Day {
        bytes32 root;
        uint64 deadline;
        uint256 left; // amount still owed to this day's list
    }

    mapping(address coin => Pool) public pools;
    mapping(address coin => mapping(uint32 day => Day)) public days_;
    mapping(address coin => mapping(uint32 day => mapping(address account => bool))) public claimed;

    event Funded(address indexed coin, address indexed from, uint256 amount, uint256 cut);
    event DayPosted(address indexed coin, uint32 indexed day, bytes32 root, uint256 shares, uint256 bonus);
    event Claimed(address indexed coin, uint32 indexed day, address indexed account, bool upgraded, uint256 paid, uint256 forfeited);
    event Swept(address indexed coin, uint32 indexed day, uint256 amount);
    event PqKeySet(bytes32 key, uint64 nonce);
    event OwnerSet(address owner);

    error NotOwner();
    error NoPqKey();
    error BadSignature();
    error NothingSent();
    error DayNotNew();
    error TooMuch();
    error NoSuchDay();
    error AlreadyClaimed();
    error BadProof();
    error ClaimWindowClosed();
    error ClaimWindowOpen();
    error PayFailed();

    constructor(IEoaPolicy policy_, address owner_) {
        policy = policy_;
        owner = owner_;
        emit OwnerSet(owner_);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    /// @notice True when the wallet has switched off its old key on X Layer.
    function isUpgraded(address account) public view returns (bool) {
        return policy.isEoaSignDisabled(account);
    }

    /// @notice Send OKB into a coin's reward pool. Anyone can fund; usually the coin's creator.
    function fund(address coin) external payable {
        if (msg.value == 0) revert NothingSent();
        uint256 cut = (msg.value * CUT_BPS) / 10_000;
        uint256 rest = msg.value - cut;
        cutOwed += cut;
        Pool storage p = pools[coin];
        p.open += rest;
        p.funded += rest;
        emit Funded(coin, msg.sender, rest, cut);
    }

    /// @notice The 32-byte message the post-quantum key signs to approve a day's list.
    function dayDigest(address coin, uint32 day, bytes32 root, uint256 shares, uint256 bonus) public view returns (bytes32) {
        return keccak256(abi.encode(DAY_TAG, block.chainid, address(this), coin, day, root, shares, bonus));
    }

    /// @notice The message the current post-quantum key signs to hand over to a new key.
    function rotateDigest(bytes32 newKey) public view returns (bytes32) {
        return keccak256(abi.encode(ROTATE_TAG, block.chainid, address(this), newKey, pqNonce));
    }

    /// @notice Set the post-quantum key. The owner sets the first one; after that only the
    /// current post-quantum key can approve a new one, so the owner's ECDSA key cannot take over.
    function setPqKey(bytes32 newKey, bytes calldata sig) external {
        if (pqKey == bytes32(0)) {
            if (msg.sender != owner) revert NotOwner();
        } else if (!_pqValid(rotateDigest(newKey), sig)) {
            revert BadSignature();
        }
        pqKey = newKey;
        emit PqKeySet(newKey, ++pqNonce);
    }

    function _pqValid(bytes32 message, bytes calldata sig) internal view returns (bool) {
        if (sig.length != SLH_DSA_SIG_LEN) return false;
        (bool ok, bytes memory out) = SLH_DSA_VERIFIER.staticcall(abi.encodePacked(pqKey, message, sig));
        return ok && out.length == 32 && abi.decode(out, (uint256)) == 1;
    }

    /// @notice Publish a day's list. `shares` is drawn from the open pool and `bonus` from the
    /// bonus pot (capped at 1/7 of it). Each leaf is (coin, day, account, share, bonus).
    /// Anyone may submit it; only a valid post-quantum signature over dayDigest makes it count.
    function postDay(address coin, uint32 day, bytes32 root, uint256 shares, uint256 bonus, bytes calldata sig) external {
        if (pqKey == bytes32(0)) revert NoPqKey();
        if (!_pqValid(dayDigest(coin, day, root, shares, bonus), sig)) revert BadSignature();
        Pool storage p = pools[coin];
        if (day <= p.lastDay) revert DayNotNew();
        if (shares > p.open || bonus > p.bonus / BONUS_RELEASE_DIVISOR) revert TooMuch();
        p.open -= shares;
        p.bonus -= bonus;
        p.lastDay = day;
        days_[coin][day] = Day(root, uint64(block.timestamp + CLAIM_WINDOW), shares + bonus);
        emit DayPosted(coin, day, root, shares, bonus);
    }

    /// @notice Claim a day's reward. Upgraded wallets get share + bonus. Old-key wallets get half
    /// the share; the other half and the bonus go to the bonus pot.
    function claim(address coin, uint32 day, uint256 share, uint256 bonus, bytes32[] calldata proof) external {
        Day storage d = days_[coin][day];
        if (d.root == bytes32(0)) revert NoSuchDay();
        if (block.timestamp > d.deadline) revert ClaimWindowClosed();
        if (claimed[coin][day][msg.sender]) revert AlreadyClaimed();
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(coin, day, msg.sender, share, bonus))));
        if (!MerkleProof.verifyCalldata(proof, d.root, leaf)) revert BadProof();
        claimed[coin][day][msg.sender] = true;

        bool up = isUpgraded(msg.sender);
        uint256 paid = up ? share + bonus : share / 2;
        uint256 forfeited = share + bonus - paid;
        d.left -= share + bonus;
        pools[coin].bonus += forfeited;
        emit Claimed(coin, day, msg.sender, up, paid, forfeited);

        (bool ok,) = msg.sender.call{value: paid}("");
        if (!ok) revert PayFailed();
    }

    /// @notice After the claim window, anyone can move a day's unclaimed amount to the bonus pot.
    function sweep(address coin, uint32 day) external {
        Day storage d = days_[coin][day];
        if (d.root == bytes32(0)) revert NoSuchDay();
        if (block.timestamp <= d.deadline) revert ClaimWindowOpen();
        uint256 amount = d.left;
        d.left = 0;
        pools[coin].bonus += amount;
        emit Swept(coin, day, amount);
    }

    function withdrawCut(address payable to) external onlyOwner {
        uint256 amount = cutOwed;
        cutOwed = 0;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert PayFailed();
    }

    function setOwner(address owner_) external onlyOwner {
        owner = owner_;
        emit OwnerSet(owner_);
    }
}
