import { describe, expect, it } from "vitest";
import { syncCartWithProducts } from "../src/cart.js";

describe("syncCartWithProducts", function () {
  it("updates base product unit_price and flags priceChanged", function () {
    const cart = [
      {
        key: "p1:base",
        product_id: "p1",
        product_name: "Soda",
        current_stock: 10,
        option_id: null,
        custom_amount: null,
        unit_price: 20,
        quantity: 2
      }
    ];
    const products = [
      {
        product_id: "p1",
        product_name: "Soda",
        current_stock: 8,
        selling_price: 25
      }
    ];

    const result = syncCartWithProducts(cart, products);
    expect(result.priceChanged).toBe(true);
    expect(result.items[0].unit_price).toBe(25);
  });

  it("updates selling option unit_price when option price changes", function () {
    const cart = [
      {
        key: "p1:opt1",
        product_id: "p1",
        product_name: "Rice",
        current_stock: 50,
        option_id: "opt1",
        custom_amount: null,
        unit_price: 100,
        quantity: 1
      }
    ];
    const products = [
      {
        product_id: "p1",
        product_name: "Rice",
        current_stock: 50,
        selling_price: 55,
        selling_options: [{ option_id: "opt1", price: 110 }]
      }
    ];

    const result = syncCartWithProducts(cart, products);
    expect(result.priceChanged).toBe(true);
    expect(result.items[0].unit_price).toBe(110);
  });

  it("preserves custom_amount unit_price even if product price changes", function () {
    const cart = [
      {
        key: "p1:custom:30",
        product_id: "p1",
        product_name: "Sugar",
        current_stock: 10,
        option_id: null,
        custom_amount: 30,
        unit_price: 30,
        quantity: 1
      }
    ];
    const products = [
      {
        product_id: "p1",
        product_name: "Sugar",
        current_stock: 10,
        selling_price: 65
      }
    ];

    const result = syncCartWithProducts(cart, products);
    expect(result.priceChanged).toBe(false);
    expect(result.items).toBe(cart);
  });
});
