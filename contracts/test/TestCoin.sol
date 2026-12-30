// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
/// Browser test only: a plain coin to exercise the holder count. Never deployed.
contract TestCoin is ERC20 { constructor() ERC20("Test", "TST") { _mint(msg.sender, 1_000_000 ether); } }
