// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;
/// Browser test only: stands in for X Layer's SLH-DSA verifier and accepts every signature,
/// so the page flow can be tested on a local chain. Never deployed.
contract AlwaysValid { fallback(bytes calldata) external returns (bytes memory) { return abi.encode(uint256(1)); } }
