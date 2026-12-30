// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

/// Test stand-in for X Layer's EoaPolicy. Only used in local tests, never deployed.
contract MockEoaPolicy {
    mapping(address => bool) public isEoaSignDisabled;
    function set(address a, bool v) external { isEoaSignDisabled[a] = v; }
}
