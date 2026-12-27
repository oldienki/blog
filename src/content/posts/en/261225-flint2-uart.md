---
title: "UART for the Flint2 OpenWrt Router"
pubDatetime: 2026-12-25T18:40:35-03:00
tags:
  - openwrt
  - embedded
  - electronics
irony: true
ogBackground: media:UART_SOLDERING
description: "How to attach UART to a router and make it look clean"
---

I try to automate both my work and my hobbies as much as possible. I hate wasting time on a trivial typo or a silly mistake when my brain suddenly locks up and my eyes glaze over after staring at something complex for too long. So I'm building an automated test rig for firmware and services—designed so that testing runs identically on both a virtualized device (QEMU/KVM) and real hardware.

For that, I need UART control over a real router (in my case, a Flint 2). And, predictably, it doesn't have an external UART port...

![Module](media:UART_USB_MODULE)

First, I picked a module. Obviously, using it should be as simple and reliable as possible. It connects to the workstation over USB, so the most convenient approach is plugging the router in with a regular USB cable. That means I'm going with a CP2102-based USB-UART module. I tested this module at 921600 baud—it runs stably, making it more than suitable as a router UART.

![Soldering](media:UART_SOLDERING)

I want to keep the router serviceable, meaning the module should detach easily from the board. So I soldered a 3-pin header onto the board, and soldered a 3-wire cable with a mating connector to the module itself. Three wires—because power is kept separate, and they only share a common ground.

![Installation](media:UART_INSTALL)

I secured the module against the enclosure wall where there's plenty of clearance, and neatly cut out an opening for USB-C.

![Magnetic USB port](media:UART_MAGNETIC_PORT)

I hate it when cables rip out fragile USB ports, so I plugged a magnetic adapter into the module's USB-C slot. I've already been reminded more than once how good a call that was ;-)

![It Works](media:UART_IT_WORKS)

Everything came up as expected and works great. I can break into U-Boot, inspect the kernel boot, and log in to the router. In other words, it does everything I need.
