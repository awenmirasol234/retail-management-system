// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SettingsPage } from "../src/pages/SettingsPage.jsx";
import { api } from "../src/api.js";

describe("SettingsPage save flow", function () {
  let container = null;
  let root = null;

  beforeEach(function () {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async function () {
    if (root) {
      await act(async function () {
        root.unmount();
      });
    }
    if (container) {
      container.remove();
      container = null;
    }
    vi.restoreAllMocks();
  });

  it("loads settings and saves the edited store name", async function () {
    const getSettings = vi.spyOn(api, "getSettings").mockResolvedValue({
      store_name: "Old Store",
      default_low_stock_threshold: 5,
      sound_enabled: 1,
      show_cashier_on_receipt: 1
    });
    const updateSettings = vi.spyOn(api, "updateSettings").mockResolvedValue({
      store_name: "New Store",
      default_low_stock_threshold: 5,
      sound_enabled: 1,
      show_cashier_on_receipt: 1
    });

    await act(async function () {
      root.render(
        React.createElement(SettingsPage, {
          currentUser: { full_name: "Owner", role: "OWNER" }
        })
      );
    });

    expect(getSettings).toHaveBeenCalledTimes(1);
    const storeNameInput = container.querySelector('input[value="Old Store"]');
    expect(storeNameInput).not.toBeNull();
    const setInputValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    ).set;
    setInputValue.call(storeNameInput, "New Store");
    await act(async function () {
      storeNameInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await act(async function () {
      container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true }));
    });

    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings.mock.calls[0][0].store_name).toBe("New Store");
    expect(container.textContent).toContain("Settings saved successfully");
  });

  it("opens Change PIN modal, validates confirmation, and calls api.changePin", async function () {
    vi.spyOn(api, "getSettings").mockResolvedValue({
      store_name: "Test Store",
      default_low_stock_threshold: 5,
      sound_enabled: 1,
      show_cashier_on_receipt: 1
    });
    const changePin = vi.spyOn(api, "changePin").mockResolvedValue({ success: true });

    await act(async function () {
      root.render(
        React.createElement(SettingsPage, {
          currentUser: { full_name: "Owner", role: "OWNER" }
        })
      );
    });

    const buttons = Array.from(container.querySelectorAll("button"));
    const openPinButton = buttons.find(function (btn) {
      return btn.textContent.includes("Change PIN");
    });
    expect(openPinButton).toBeDefined();

    await act(async function () {
      openPinButton.click();
    });

    const setInputValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    ).set;

    const currentInput = document.body.querySelector('input[placeholder="Enter current PIN"]');
    const newInput = document.body.querySelector('input[placeholder="Enter new PIN"]');
    const confirmInput = document.body.querySelector('input[placeholder="Re-enter new PIN"]');
    expect(currentInput).not.toBeNull();
    expect(newInput).not.toBeNull();
    expect(confirmInput).not.toBeNull();

    await act(async function () {
      setInputValue.call(currentInput, "1234");
      currentInput.dispatchEvent(new Event("input", { bubbles: true }));
      setInputValue.call(newInput, "5678");
      newInput.dispatchEvent(new Event("input", { bubbles: true }));
      setInputValue.call(confirmInput, "9999");
      confirmInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const modalForm = currentInput.closest("form");
    await act(async function () {
      modalForm.dispatchEvent(new Event("submit", { bubbles: true }));
    });

    expect(changePin).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("New PIN and confirmation do not match");

    await act(async function () {
      setInputValue.call(confirmInput, "5678");
      confirmInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await act(async function () {
      modalForm.dispatchEvent(new Event("submit", { bubbles: true }));
    });

    expect(changePin).toHaveBeenCalledTimes(1);
    expect(changePin).toHaveBeenCalledWith({
      current_pin: "1234",
      new_pin: "5678"
    });
    expect(container.textContent).toContain("PIN updated successfully");
  });

  it("shows backend error message when Change PIN fails", async function () {
    vi.spyOn(api, "getSettings").mockResolvedValue({
      store_name: "Test Store",
      default_low_stock_threshold: 5,
      sound_enabled: 1,
      show_cashier_on_receipt: 1
    });
    vi.spyOn(api, "changePin").mockRejectedValue(new Error("Current PIN is incorrect"));

    await act(async function () {
      root.render(
        React.createElement(SettingsPage, {
          currentUser: { full_name: "Owner", role: "OWNER" }
        })
      );
    });

    const buttons = Array.from(container.querySelectorAll("button"));
    const openPinButton = buttons.find(function (btn) {
      return btn.textContent.includes("Change PIN");
    });

    await act(async function () {
      openPinButton.click();
    });

    const setInputValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    ).set;

    const currentInput = document.body.querySelector('input[placeholder="Enter current PIN"]');
    const newInput = document.body.querySelector('input[placeholder="Enter new PIN"]');
    const confirmInput = document.body.querySelector('input[placeholder="Re-enter new PIN"]');

    await act(async function () {
      setInputValue.call(currentInput, "0000");
      currentInput.dispatchEvent(new Event("input", { bubbles: true }));
      setInputValue.call(newInput, "5678");
      newInput.dispatchEvent(new Event("input", { bubbles: true }));
      setInputValue.call(confirmInput, "5678");
      confirmInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const modalForm = currentInput.closest("form");
    await act(async function () {
      modalForm.dispatchEvent(new Event("submit", { bubbles: true }));
    });

    expect(document.body.textContent).toContain("Current PIN is incorrect");
  });
});
