// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

/// Test stand-in for X Layer's SLH-DSA verifier precompile, placed at its address in local tests.
/// Tests sign with OKX's xlayer-pqc SDK, check the signature with the SDK, then allow exactly
/// the precompile input the SDK builds. So a test passes only if the contract sends the
/// precompile the same bytes the SDK says are valid.
contract MockSlhDsa {
    mapping(bytes32 => bool) public good;
    function allow(bytes32 inputHash) external { good[inputHash] = true; }
    fallback(bytes calldata input) external returns (bytes memory) {
        return abi.encode(good[keccak256(input)] ? uint256(1) : uint256(0));
    }
}
