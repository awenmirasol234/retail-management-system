import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  Wallet
} from "lucide-react";
import {
  listAllProducts,
  listCategories,
  listCustomers,
  listLowStockProducts,
  listSellingOptions,
  lookupBarcode,
  processSale
} from "../api.js";
import { DEFAULT_CAPABILITIES, getPageDescription } from "../navigation.js";
import {
  buildCartKey,
  calculateProductCartStockUsage,
  canAddStockToCart,
  computeItemBaseQuantity,
  computeLocalCartTotals,
  syncCartWithProducts
} from "../cart.js";
import { formatPeso, formatCompactPeso, formatQuantity, formatQuantityWithUnit } from "../format.js";
import { getStockLevel, filterProducts, STOCK_LEVELS } from "../products.js";
import { Badge } from "../components/Badge.jsx";
import { Button } from "../components/Button.jsx";
import { CategoryFilterChips } from "../components/CategoryFilterChips.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { FormActions } from "../components/FormActions.jsx";
import { Input } from "../components/Input.jsx";
import { Modal } from "../components/Modal.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PaymentMethodToggle } from "../components/PaymentMethodToggle.jsx";
import { ProductThumb } from "../components/ProductThumb.jsx";
import { QuantitySelector } from "../components/QuantitySelector.jsx";
import { ReceiptView } from "../components/ReceiptView.jsx";
import { SearchInput } from "../components/SearchInput.jsx";
import { PosCheckoutModal } from "../components/PosCheckoutModal.jsx";
import { PosOptionPickerModal } from "../components/PosOptionPickerModal.jsx";
import { FlyToCartOverlay } from "../components/FlyToCartOverlay.jsx";
import { Skeleton } from "../components/Skeleton.jsx";
import { useDelayedSkeleton } from "../use-delayed-skeleton.js";
import { usePosAnimation } from "../use-pos-animation.js";

const PRODUCT_PAGE_SIZE = 200;

export function PosPage(props) {
  const searchInputRef = useRef(null);
  const capabilities = props.capabilities || DEFAULT_CAPABILITIES;

  const [products, setProducts] = useState([]);
  const [hasLoadedProducts, setHasLoadedProducts] = useState(false);
  const [catalogLoadFailed, setCatalogLoadFailed] = useState(false);
  const showProductSkeleton = useDelayedSkeleton(!hasLoadedProducts && !catalogLoadFailed);
  const [categories, setCategories] = useState([]);
  const [lowStockProducts, setLowStockProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  let initialError = "";
  if (props && props.initialErrorBanner) {
    initialError = props.initialErrorBanner;
  }
  const [errorBanner, setErrorBanner] = useState(initialError);

  let initialCart = [];
  if (props && props.initialCartItems) {
    initialCart = props.initialCartItems;
  }
  const [localCartItems, setLocalCartItems] = useState(initialCart);
  let cartItems = localCartItems;
  if (props && props.cartItems !== undefined) {
    cartItems = props.cartItems;
  }

  const latestCart = useRef(cartItems);
  const isMounted = useRef(false);
  useLayoutEffect(function trackCart() {
    latestCart.current = cartItems;
  }, [cartItems]);
  useLayoutEffect(function trackMount() {
    isMounted.current = true;
    return function cleanup() {
      isMounted.current = false;
    };
  }, []);

  function setCartItems(updater) {
    let nextCart = updater;
    if (typeof updater === "function") {
      nextCart = updater(latestCart.current);
    }
    latestCart.current = nextCart;
    if (props && typeof props.onCartChange === "function") {
      props.onCartChange(nextCart);
    } else {
      setLocalCartItems(nextCart);
    }
  }

  let initialDiscount = 0;
  if (props && props.initialOrderDiscount !== undefined) {
    initialDiscount = props.initialOrderDiscount;
  }
  const [localOrderDiscount, setLocalOrderDiscount] = useState(initialDiscount);
  let orderDiscount = localOrderDiscount;
  if (props && props.orderDiscount !== undefined) {
    orderDiscount = props.orderDiscount;
  }

  function setOrderDiscount(updater) {
    if (props && typeof props.onDiscountChange === "function") {
      if (typeof updater === "function") {
        props.onDiscountChange(updater(orderDiscount));
      } else {
        props.onDiscountChange(updater);
      }
    } else {
      setLocalOrderDiscount(updater);
    }
  }
  const [paymentMethod, setPaymentMethod] = useState("CASH");

  let initialPicker = null;
  if (props && props.initialPickerState) {
    initialPicker = props.initialPickerState;
  }
  const [pickerState, setPickerState] = useState(initialPicker);
  let initialSelectedOption = "base";
  if (props && props.initialSelectedOptionId) {
    initialSelectedOption = props.initialSelectedOptionId;
  }
  const [selectedOptionId, setSelectedOptionId] = useState(initialSelectedOption);
  const [customPesoInput, setCustomPesoInput] = useState("");

  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [discountDraft, setDiscountDraft] = useState("");

  const [lowStockModalOpen, setLowStockModalOpen] = useState(false);

  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  let defaultCollapsed = false;
  if (props && props.initialCartCollapsed !== undefined) {
    defaultCollapsed = props.initialCartCollapsed;
  } else if (typeof window !== "undefined" && window.innerWidth < 1024) {
    defaultCollapsed = true;
  }
  const [cartCollapsed, setCartCollapsed] = useState(defaultCollapsed);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const {
    activeFlyers,
    cartBadgeBumping,
    pendingSourceRect,
    setPendingSourceRect,
    addingStates,
    setProductAddingState,
    triggerFlyAnimation,
    triggerCartBadgeBump,
    handleFlyerComplete,
    playCheckoutSound
  } = usePosAnimation({
    cartCollapsed: cartCollapsed,
    initialAddingStates: props.initialAddingStates
  });

  const [amountPaidInput, setAmountPaidInput] = useState("");
  const [customerIdInput, setCustomerIdInput] = useState("");
  const [submittingSale, setSubmittingSale] = useState(false);
  const submittingSaleRef = useRef(false);
  const [paymentStage, setPaymentStage] = useState("idle");
  const [pendingReceipt, setPendingReceipt] = useState(null);
  const [completedReceipt, setCompletedReceipt] = useState(null);

  const catalogRequestVersion = useRef(0);

  async function loadCatalog() {
    catalogRequestVersion.current = catalogRequestVersion.current + 1;
    const currentRequest = catalogRequestVersion.current;
    setErrorBanner("");
    setCatalogLoadFailed(false);
    try {
      let customerList = [];
      if (capabilities.customer_credit) {
        try {
          customerList = await listCustomers();
        } catch (customerError) {
          customerList = [];
        }
      }

      let categoriesPromise = Promise.resolve([]);
      if (capabilities.catalog_extras) {
        categoriesPromise = listCategories();
      }
      const results = await Promise.all([
        listAllProducts({
          pageSize: PRODUCT_PAGE_SIZE,
          shouldContinue: function isRequestCurrent() {
            if (!isMounted.current) {
              return false;
            }
            return currentRequest === catalogRequestVersion.current;
          }
        }),
        categoriesPromise,
        listLowStockProducts()
      ]);
      if (!isMounted.current || currentRequest !== catalogRequestVersion.current) {
        return;
      }
      if (results[0] === null) {
        return;
      }
      const allProducts = results[0];
      const activeProducts = [];
      for (let index = 0; index < allProducts.length; index++) {
        if (allProducts[index].is_active) {
          activeProducts.push(allProducts[index]);
        }
      }
      setProducts(activeProducts);
      if (latestCart.current.length > 0) {
        const synced = syncCartWithProducts(latestCart.current, activeProducts);
        if (synced.items !== latestCart.current) {
          setCartItems(synced.items);
        }
        if (synced.priceChanged) {
          setErrorBanner("Product prices were updated. Please review cart totals.");
        }
      }
      setHasLoadedProducts(true);
      setCategories(results[1]);
      setLowStockProducts(results[2]);
      setCustomers(customerList);
    } catch (error) {
      if (isMounted.current && currentRequest === catalogRequestVersion.current) {
        if (!hasLoadedProducts) {
          setCatalogLoadFailed(true);
        }
        setErrorBanner(error.message);
      }
    }
  }

  useEffect(function initLoad() {
    let lastLoadedAt = Date.now();
    loadCatalog();

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        const now = Date.now();
        if (now - lastLoadedAt >= 30000) {
          lastLoadedAt = now;
          loadCatalog();
        }
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return function cancelCatalogRequest() {
      catalogRequestVersion.current = catalogRequestVersion.current + 1;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(function bindCtrlKShortcut() {
    function onKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (searchInputRef.current) {
          searchInputRef.current.focus();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return function cleanup() {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(function bindResizeListener() {
    function handleResize() {
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setCartCollapsed(true);
      }
    }
    window.addEventListener("resize", handleResize);
    return function cleanup() {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  function isPickerOptionAvailable(product, option, currentCart) {
    const requiredBaseQty = computeItemBaseQuantity({
      product: product,
      option: option,
      quantity: 1
    });
    return canAddStockToCart({
      cartItems: currentCart,
      product: product,
      additionalBaseQuantity: requiredBaseQty
    }).allowed;
  }

  function addItemToCart(product, option, customAmount, sourceElementOrRect) {
    setErrorBanner("");
    if (!product) {
      return false;
    }
    if (customAmount !== null && customAmount !== undefined) {
      const parsedCustomAmount = Number(customAmount);
      if (!Number.isFinite(parsedCustomAmount) || parsedCustomAmount <= 0) {
        setErrorBanner("Custom amount must be greater than zero");
        return false;
      }
    }
    if (getStockLevel(product) === STOCK_LEVELS.OUT) {
      setErrorBanner(product.product_name + " is out of stock");
      return false;
    }

    const baseQuantityPerUnit = computeItemBaseQuantity({
      product: product,
      option: option,
      customAmount: customAmount,
      quantity: 1
    });

    const stockCheck = canAddStockToCart({
      cartItems: latestCart.current,
      product: product,
      additionalBaseQuantity: baseQuantityPerUnit
    });

    if (!stockCheck.allowed) {
      setErrorBanner(stockCheck.message);
      return false;
    }

    let optionIdForKey = null;
    if (option) {
      optionIdForKey = option.option_id;
    }
    const key = buildCartKey(product.product_id, optionIdForKey, customAmount);
    setCartItems(function updateCart(previous) {
      const next = [];
      let found = false;
      for (let index = 0; index < previous.length; index++) {
        const existing = previous[index];
        if (existing.key === key && existing.custom_amount === null) {
          found = true;
          next.push(
            Object.assign({}, existing, {
              quantity: existing.quantity + 1
            })
          );
        } else {
          next.push(existing);
        }
      }

      if (!found) {
        let label = "1 " + product.base_unit;
        let unitPrice = product.selling_price;
        let optionId = null;
        let customValue = null;

        if (customAmount !== null && customAmount !== undefined) {
          customValue = Number(customAmount);
          unitPrice = customValue;
          label = "Custom (" + formatPeso(customValue) + ")";
        } else if (option) {
          optionId = option.option_id;
          unitPrice = option.price;
          label = option.option_name;
        }

        next.push({
          key: key,
          product_id: product.product_id,
          product_name: product.product_name,
          image_url: product.image_url,
          base_unit: product.base_unit,
          current_stock: product.current_stock,
          base_quantity_per_unit: baseQuantityPerUnit,
          option_id: optionId,
          option_label: label,
          custom_amount: customValue,
          unit_price: unitPrice,
          quantity: 1
        });
      }
      return next;
    });
    triggerFlyAnimation(product, sourceElementOrRect);
    return true;
  }

  async function handleProductCardClick(product, event) {
    if (!product) {
      return;
    }
    const currentState = addingStates[product.product_id];
    if (currentState === "loading" || currentState === "success") {
      return;
    }

    setErrorBanner("");
    if (getStockLevel(product) === STOCK_LEVELS.OUT) {
      setErrorBanner(product.product_name + " is out of stock");
      return;
    }

    setProductAddingState(product.product_id, "loading");

    let sourceRect = null;
    if (event && event.currentTarget && typeof event.currentTarget.getBoundingClientRect === "function") {
      sourceRect = event.currentTarget.getBoundingClientRect();
    }

    try {
      let options = [];
      if (capabilities.selling_options) {
        options = await listSellingOptions(product.product_id);
      }
      if (!isMounted.current) {
        return;
      }
      const activeOptions = [];
      for (let index = 0; index < options.length; index++) {
        if (options[index].is_active) {
          activeOptions.push(options[index]);
        }
      }

      if (
        activeOptions.length > 0 ||
        (capabilities.custom_amount_sales && product.allow_custom_amount)
      ) {
        setProductAddingState(product.product_id, "idle");
        setErrorBanner("");
        setCustomPesoInput("");
        let defaultOptionId = "";
        if (isPickerOptionAvailable(product, null, latestCart.current)) {
          defaultOptionId = "base";
        } else {
          for (let index = 0; index < activeOptions.length; index++) {
            if (isPickerOptionAvailable(product, activeOptions[index], latestCart.current)) {
              defaultOptionId = activeOptions[index].option_id;
              break;
            }
          }
        }
        setSelectedOptionId(defaultOptionId);
        setPendingSourceRect(sourceRect);
        setPickerState({
          product: product,
          options: activeOptions
        });
        return;
      }

      const added = addItemToCart(product, null, null, sourceRect);
      if (added) {
        setProductAddingState(product.product_id, "success");
        triggerCartBadgeBump();
      } else {
        setProductAddingState(product.product_id, "error");
      }
    } catch (error) {
      if (isMounted.current) {
        setProductAddingState(product.product_id, "error");
        setErrorBanner(error.message);
      }
    }
  }

  async function handleSearchKeyDown(event) {
    if (event.key !== "Enter") {
      return;
    }
    const trimmed = searchQuery.trim();
    if (trimmed.length === 0) {
      return;
    }
    event.preventDefault();
    try {
      const match = await lookupBarcode(trimmed);
      if (!isMounted.current) {
        return;
      }
      let searchRect = null;
      if (searchInputRef.current && typeof searchInputRef.current.getBoundingClientRect === "function") {
        searchRect = searchInputRef.current.getBoundingClientRect();
      }
      const added = addItemToCart(match.product, match.option, null, searchRect);
      if (added) {
        setSearchQuery(function clearScannedQuery(currentQuery) {
          if (currentQuery.trim() === trimmed) {
            return "";
          }
          return currentQuery;
        });
      }
    } catch (error) {
      if (isMounted.current) {
        setErrorBanner(error.message);
      }
    }
  }

  function setCartItemQty(itemKey, targetQuantity) {
    setErrorBanner("");
    const currentCart = latestCart.current;
    const parsedQty = Math.floor(Number(targetQuantity));
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      return false;
    }

    let targetItem = null;
    for (let index = 0; index < currentCart.length; index++) {
      if (currentCart[index].key === itemKey) {
        targetItem = currentCart[index];
        break;
      }
    }

    if (!targetItem) {
      return false;
    }

    const delta = parsedQty - targetItem.quantity;
    if (delta > 0) {
      let targetProduct = null;
      for (let index = 0; index < products.length; index++) {
        if (products[index].product_id === targetItem.product_id) {
          targetProduct = products[index];
          break;
        }
      }

      if (!targetProduct) {
        targetProduct = {
          product_id: targetItem.product_id,
          product_name: targetItem.product_name,
          base_unit: targetItem.base_unit,
          current_stock: targetItem.current_stock
        };
      }

      let perUnit = Number(targetItem.base_quantity_per_unit);
      if (!Number.isFinite(perUnit) || perUnit <= 0) {
        perUnit = 1;
      }
      const additionalBaseQuantity = perUnit * delta;

      const stockCheck = canAddStockToCart({
        cartItems: currentCart,
        product: targetProduct,
        additionalBaseQuantity: additionalBaseQuantity
      });

      if (!stockCheck.allowed) {
        setErrorBanner(stockCheck.message);
        return false;
      }
    }

    setCartItems(function update(previous) {
      const next = [];
      for (let index = 0; index < previous.length; index++) {
        const item = previous[index];
        if (item.key === itemKey) {
          next.push(Object.assign({}, item, { quantity: parsedQty }));
        } else {
          next.push(item);
        }
      }
      return next;
    });
    return true;
  }

  function changeCartItemQty(itemKey, delta) {
    const currentCart = latestCart.current;
    let currentQty = 1;
    for (let index = 0; index < currentCart.length; index++) {
      if (currentCart[index].key === itemKey) {
        currentQty = currentCart[index].quantity;
        break;
      }
    }
    const nextQty = currentQty + delta;
    if (nextQty > 0) {
      setCartItemQty(itemKey, nextQty);
    }
  }

  function removeCartItem(itemKey) {
    setErrorBanner("");
    setCartItems(function update(previous) {
      const next = [];
      for (let index = 0; index < previous.length; index++) {
        if (previous[index].key !== itemKey) {
          next.push(previous[index]);
        }
      }
      return next;
    });
  }

  function clearCart() {
    setCartItems([]);
    setOrderDiscount(0);
    setPaymentMethod("CASH");
    setErrorBanner("");
    setClearConfirmOpen(false);
    setMobileCartOpen(false);
  }

  function handleRequestClearCart() {
    if (cartItems.length === 0) {
      return;
    }
    setClearConfirmOpen(true);
  }

  function handlePaymentMethodChange(newMethod) {
    setPaymentMethod(newMethod);
    if (newMethod === "CASH") {
      setAmountPaidInput("");
    } else if (newMethod === "CREDIT") {
      setAmountPaidInput("0");
    }
  }

  function openCheckoutModal() {
    if (cartItems.length === 0) {
      return;
    }
    setErrorBanner("");
    if (paymentMethod === "CASH") {
      setAmountPaidInput("");
    } else {
      setAmountPaidInput("0");
    }
    setCheckoutModalOpen(true);
  }

  function finishPaymentConfirmation(receipt) {
    setCheckoutModalOpen(false);
    setPaymentStage("idle");
    setPendingReceipt(null);
    if (receipt) {
      setCompletedReceipt(receipt);
    }
  }

  function closeCheckoutModal() {
    setCheckoutModalOpen(false);
    setPaymentStage("idle");
    setPendingReceipt(null);
  }

  async function handleCompleteSale(event) {
    event.preventDefault();
    if (submittingSaleRef.current) {
      return;
    }
    setErrorBanner("");

    if (paymentMethod !== "CASH" && customerIdInput.trim().length === 0) {
      setErrorBanner("Please select a customer for credit / utang sale");
      return;
    }

    submittingSaleRef.current = true;
    setSubmittingSale(true);
    setPaymentStage("processing");

    try {
      const payloadItems = [];
      for (let index = 0; index < cartItems.length; index++) {
        const item = cartItems[index];
        if (item.custom_amount !== null) {
          payloadItems.push({
            product_id: item.product_id,
            custom_amount: item.custom_amount
          });
        } else {
          payloadItems.push({
            product_id: item.product_id,
            option_id: item.option_id,
            quantity: item.quantity
          });
        }
      }

      let createdBy = "owner";
      if (props && props.currentUser && props.currentUser.username) {
        createdBy = props.currentUser.username;
      }

      const payload = {
        items: payloadItems,
        discount_amount: totals.discount,
        payment_method: paymentMethod,
        created_by: createdBy
      };

      if (props.activeShift && props.activeShift.shift_id) {
        payload.shift_id = props.activeShift.shift_id;
      }

      if (paymentMethod === "CASH") {
        payload.amount_paid = Number(amountPaidInput);
      } else {
        payload.customer_id = customerIdInput.trim();
        payload.amount_paid = 0;
      }

      const result = await processSale(payload);
      playCheckoutSound();
      if (props.onShiftChange) {
        props.onShiftChange();
      }
      clearCart();
      setCustomerIdInput("");
      setAmountPaidInput("");
      setPendingReceipt(result);
      setPaymentStage("success");
      loadCatalog();
    } catch (error) {
      setPaymentStage("idle");
      setErrorBanner(error.message);
    } finally {
      submittingSaleRef.current = false;
      setSubmittingSale(false);
    }
  }

  const categoryProducts = [];
  for (let index = 0; index < products.length; index++) {
    const product = products[index];
    if (selectedCategoryId !== "ALL" && product.category_id !== selectedCategoryId) {
      continue;
    }
    categoryProducts.push(product);
  }
  const filteredProducts = filterProducts(categoryProducts, searchQuery);

  const totals = computeLocalCartTotals(cartItems, orderDiscount);

  const tenderedValue = Number(amountPaidInput);
  let changePreview = 0;
  if (Number.isFinite(tenderedValue) && tenderedValue > totals.total) {
    changePreview = Math.round((tenderedValue - totals.total) * 100) / 100;
  }

  let errorElement = null;
  if (errorBanner && pickerState === null && !mobileCartOpen && !checkoutModalOpen && !discountModalOpen) {
    errorElement = (
      <ErrorBanner
        message={errorBanner}
        onDismiss={function dismissError() {
          setErrorBanner("");
        }}
        className="relative z-[60] mb-4 sm:mb-5"
      />
    );
  }

  let lowStockBadge = null;
  if (lowStockProducts.length > 0) {
    lowStockBadge = (
      <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-2xs font-bold text-white shadow-xs">
        {lowStockProducts.length}
      </span>
    );
  }

  function openDiscountModal() {
    setDiscountDraft(String(orderDiscount));
    setDiscountModalOpen(true);
  }

  let discountSummaryRow = (
    <div className="flex items-center justify-between text-xs">
      <span className="text-[#777777]">Discount</span>
      <button
        type="button"
        onClick={openDiscountModal}
        className="inline-flex items-center gap-1 font-medium text-[#777777] hover:text-[#171717] cursor-pointer transition-colors"
      >
        <Tag className="h-3 w-3" />
        <span>+ Add Discount</span>
      </button>
    </div>
  );
  if (totals.discount > 0) {
    discountSummaryRow = (
      <div className="flex items-center justify-between text-xs">
        <button
          type="button"
          onClick={openDiscountModal}
          className="inline-flex items-center gap-1 font-medium text-[#777777] hover:text-[#171717] underline cursor-pointer transition-colors"
        >
          <Tag className="h-3 w-3" />
          <span>Discount (Edit)</span>
        </button>
        <span className="font-mono font-medium text-[#171717]">
          {"-" + formatPeso(totals.discount)}
        </span>
      </div>
    );
  }

  function handleSelectCategory(categoryId) {
    setSelectedCategoryId(categoryId);
  }

  let productGridContent = null;
  if (!hasLoadedProducts && catalogLoadFailed) {
    productGridContent = (
      <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-[#E9E9E9] bg-white text-sm text-[#777777]">
        Could not load products.
      </div>
    );
  } else if (!hasLoadedProducts && showProductSkeleton) {
    const skeletonCards = [];
    for (let index = 0; index < 6; index++) {
      skeletonCards.push(
        <div
          key={index}
          aria-hidden="true"
          className="flex flex-col overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white justify-between"
        >
          <div>
            <div className="relative h-30 w-full overflow-hidden border-b border-[#E9E9E9] bg-[#EEEEED]">
              <Skeleton className="absolute left-2 top-2 h-4 w-16 rounded-md bg-[#E2E2E1]" />
            </div>
            <div className="p-2 sm:p-2.5 pb-0 sm:pb-0">
              <Skeleton className="h-3 w-3/4 rounded bg-[#E2E2E1]" />
              <Skeleton className="mt-1.5 h-2.5 w-1/2" />
              <Skeleton className="mt-1.5 h-3 w-1/3 rounded bg-[#E2E2E1]" />
            </div>
          </div>
          <div className="p-2 sm:p-2.5 pt-2 sm:pt-2">
            <Skeleton className="h-10 rounded-lg sm:rounded-md" />
          </div>
        </div>
      );
    }
    productGridContent = (
      <div
        role="status"
        aria-label="Loading products"
        className="pos-product-grid"
      >
        {skeletonCards}
      </div>
    );
  } else if (!hasLoadedProducts) {
    productGridContent = null;
  } else if (filteredProducts.length === 0) {
    let posEmptyMessage = "No products found. Add items in Inventory.";
    let posEmptyAction = null;

    if (products.length === 0) {
      const isOwner = Boolean(props && props.currentUser && props.currentUser.role === "OWNER");
      if (isOwner && props && typeof props.onNavigate === "function") {
        posEmptyAction = {
          label: "Add in Inventory",
          onClick: function goToInventory() {
            props.onNavigate("inventory");
          }
        };
      }
    } else {
      const hasSearch = searchQuery.trim().length > 0;
      const hasCategory = selectedCategoryId !== "ALL";
      if (hasSearch && !hasCategory) {
        posEmptyMessage = 'No products matching "' + searchQuery.trim() + '".';
      } else {
        posEmptyMessage = "No matching products found.";
      }
      let clearLabel = "Clear Filters";
      if (hasSearch && !hasCategory) {
        clearLabel = "Clear Search";
      }
      posEmptyAction = {
        label: clearLabel,
        variant: "secondary",
        onClick: function clearPosFilters() {
          setSearchQuery("");
          setSelectedCategoryId("ALL");
        }
      };
    }

    productGridContent = (
      <div className="rounded-2xl border border-dashed border-[#E9E9E9] bg-white">
        <EmptyState
          message={posEmptyMessage}
          padding="lg"
          action={posEmptyAction}
        />
      </div>
    );
  } else {
    productGridContent = (
      <div className="pos-product-grid">
        {filteredProducts.map(function renderCard(product) {
          let categoryName = product.base_unit;
          if (product.category_name) {
            categoryName = product.category_name;
          }

          const cartStockUsage = calculateProductCartStockUsage(cartItems, product.product_id);
          let availableStock = Number(product.current_stock) - cartStockUsage;
          availableStock = Math.round(availableStock * 10000) / 10000;
          if (availableStock < 0) {
            availableStock = 0;
          }
          const isOut = getStockLevel(product) === STOCK_LEVELS.OUT;
          const remainingStockLevel = getStockLevel(
            Object.assign({}, product, { current_stock: availableStock })
          );
          let stockBadge = null;
          if (isOut) {
            stockBadge = (
              <div className="absolute left-2 top-2 z-10 rounded-md bg-rose-600 px-1.5 py-0.5 font-mono text-3xs sm:text-2xs font-semibold text-white shadow-xs">
                Out of Stock
              </div>
            );
          } else if (remainingStockLevel === STOCK_LEVELS.LOW) {
            stockBadge = (
              <div className="absolute left-2 top-2 z-10 rounded-md border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-3xs sm:text-2xs font-semibold text-amber-900 shadow-xs">
                {"Low: " + formatQuantity(availableStock)}
              </div>
            );
          } else {
            stockBadge = (
              <div className="absolute left-2 top-2 z-10 rounded-md bg-[#171717]/85 backdrop-blur-xs px-1.5 py-0.5 font-mono text-3xs sm:text-2xs font-medium text-white shadow-xs">
                {"Stock: " + formatQuantity(availableStock)}
              </div>
            );
          }

          let cardClickClass = "cursor-pointer";
          const buttonState = addingStates[product.product_id] || "idle";
          const isBusy = buttonState === "loading" || buttonState === "success";

          if (isOut) {
            cardClickClass = "cursor-not-allowed opacity-75";
          } else if (isBusy) {
            cardClickClass = "cursor-wait";
          }

          let addToCartButton = null;
          if (isOut) {
            addToCartButton = (
              <button
                type="button"
                disabled={true}
                className="flex w-full min-h-[40px] items-center justify-center gap-1 rounded-lg sm:rounded-md border border-[#E9E9E9] bg-[#EEEEED] py-2.5 text-xs font-semibold text-[#777777] cursor-not-allowed opacity-75"
              >
                <span>Out of Stock</span>
              </button>
            );
          } else if (buttonState === "loading") {
            addToCartButton = (
              <button
                type="button"
                disabled={true}
                aria-label={"Adding " + product.product_name + " to cart"}
                className="btn-glossy btn-glossy-secondary flex w-full min-h-[40px] items-center justify-center gap-1 rounded-lg sm:rounded-md border border-[#E9E9E9] bg-[#F5F5F4] py-2.5 text-xs font-semibold text-[#171717] cursor-wait opacity-90 transition-all duration-200 ease-in-out"
              >
                <Loader2 className="h-3 w-3 animate-spin text-[#171717]" />
                <span>Adding...</span>
              </button>
            );
          } else if (buttonState === "success") {
            addToCartButton = (
              <button
                type="button"
                disabled={true}
                aria-label={product.product_name + " added to cart"}
                className="btn-glossy btn-glossy-primary flex w-full min-h-[40px] items-center justify-center gap-1 rounded-lg sm:rounded-md border border-[#9BD843] bg-[#B9F36B] py-2.5 text-xs font-bold text-[#171717] shadow-xs cursor-default transition-all duration-200 ease-in-out"
              >
                <Check className="h-3.5 w-3.5 stroke-[2.5] text-[#171717]" />
                <span>Added</span>
              </button>
            );
          } else if (buttonState === "error") {
            addToCartButton = (
              <button
                type="button"
                disabled={true}
                aria-label={"Failed to add " + product.product_name}
                className="flex w-full min-h-[40px] items-center justify-center gap-1 rounded-lg sm:rounded-md border border-rose-300 bg-rose-50 py-2.5 text-xs font-semibold text-rose-700 cursor-default transition-all duration-200 ease-in-out"
              >
                <AlertCircle className="h-3 w-3 text-rose-600" />
                <span>Failed</span>
              </button>
            );
          } else {
            addToCartButton = (
              <button
                type="button"
                aria-label={"Add " + product.product_name + " to cart"}
                onClick={function onAddClick(event) {
                  handleProductCardClick(product, event);
                }}
                className="btn-glossy btn-glossy-secondary flex w-full min-h-[40px] items-center justify-center gap-1 rounded-lg sm:rounded-md border border-[#E9E9E9] bg-white py-2.5 text-xs font-semibold text-[#171717] hover:bg-[#EEEEED] active:bg-[#E2E2E1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#171717] transition-all duration-200 ease-in-out cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                <span>Add to Cart</span>
              </button>
            );
          }

          return (
            <div
              key={product.product_id}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white text-left transition-[border-color,box-shadow] hover:border-[#171717]/30 hover:shadow-xs justify-between"
            >
              <div>
                <div
                  onClick={function onCardClick(event) {
                    if (!isOut && !isBusy) {
                      handleProductCardClick(product, event);
                    }
                  }}
                  className={cardClickClass}
                >
                  <div className="relative h-30 w-full overflow-hidden bg-white border-b border-[#E9E9E9]">
                    {stockBadge}
                    <ProductThumb
                      imageUrl={product.image_url}
                      name={product.product_name}
                      fullBleed={true}
                    />
                  </div>
                  <div className="p-2 sm:p-2.5 pb-0 sm:pb-0">
                    <div className="truncate text-xs font-medium text-[#171717]">
                      {product.product_name}
                    </div>
                    <div className="mt-0.5 truncate text-2xs text-[#777777]">
                      {categoryName}
                    </div>
                    <div className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[#171717]">
                      {formatPeso(product.selling_price)}
                    </div>
                  </div>
                </div>
              </div>
              <div className="p-2 sm:p-2.5 pt-2 sm:pt-2">
                {addToCartButton}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  let cartListContent = null;
  if (cartItems.length === 0) {
    cartListContent = (
      <EmptyState message="Tap a product or scan a barcode" padding="lg" tone="faint" />
    );
  } else {
    cartListContent = cartItems.map(function renderCartItem(item) {
      const lineSubtotal = Math.round(item.unit_price * item.quantity * 100) / 100;
      let qtyControl = <span className="font-mono text-xs text-[#777777]">Tingi</span>;
      if (item.custom_amount === null) {
        qtyControl = (
          <QuantitySelector
            value={item.quantity}
            onChange={function onQtyChange(newQty) {
              return setCartItemQty(item.key, newQty);
            }}
            onIncrement={function inc() {
              changeCartItemQty(item.key, 1);
            }}
            onDecrement={function dec() {
              changeCartItemQty(item.key, -1);
            }}
            min={1}
          />
        );
      }

      return (
        <div key={item.key} className="flex items-center gap-2.5 py-3 sm:gap-3.5 sm:py-3.5">
          <ProductThumb
            imageUrl={item.image_url}
            name={item.product_name}
            size="md"
            bg="white"
            border={false}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-[#171717]">
              {item.product_name}
            </div>
            <div className="mt-0.5 truncate text-2xs text-[#777777]">{item.option_label}</div>
            <div className="mt-2 flex items-center gap-2">{qtyControl}</div>
          </div>
          <div className="flex flex-col items-end gap-2.5">
            <button
              type="button"
              onClick={function remove() {
                removeCartItem(item.key);
              }}
              title={"Remove " + item.product_name}
              aria-label={"Remove " + item.product_name}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#777777] hover:bg-rose-50 hover:text-rose-600 cursor-pointer transition-colors"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <div className="font-mono text-sm font-semibold text-[#171717]">
              {formatPeso(lineSubtotal)}
            </div>
          </div>
        </div>
      );
    });
  }

  let lowStockBody = <EmptyState message="All products are stocked." padding="sm" />;
  if (lowStockProducts.length > 0) {
    lowStockBody = (
      <div className="divide-y divide-[#E9E9E9]">
        {lowStockProducts.map(function renderLowStock(product) {
          const isOut = Number(product.current_stock) <= 0;
          let stockTone = "amber";
          let stockLabel = formatQuantityWithUnit(product.current_stock, product.base_unit);
          if (isOut) {
            stockTone = "red";
            stockLabel = "OUT OF STOCK";
          }
          return (
            <div key={product.product_id} className="flex items-center justify-between py-3.5">
              <div>
                <div className="text-sm font-semibold text-[#171717]">{product.product_name}</div>
                <div className="mt-0.5 font-mono text-xs text-[#777777]">
                  Reorder at {formatQuantityWithUnit(product.reorder_level, product.base_unit)}
                </div>
              </div>
              <Badge tone={stockTone} className="font-mono shrink-0">
                {stockLabel}
              </Badge>
            </div>
          );
        })}
      </div>
    );
  }

  let receiptBody = null;
  if (completedReceipt) {
    receiptBody = (
      <ReceiptView sale={completedReceipt.sale} items={completedReceipt.items} />
    );
  }

  const cartFooterContent = (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#777777]">Subtotal</span>
          <span className="font-mono font-medium text-[#171717]">
            {formatPeso(totals.subtotal)}
          </span>
        </div>
        {discountSummaryRow}
        <div className="flex items-center justify-between pt-2">
          <span className="text-base font-bold text-[#171717]">Total</span>
          <span className="font-mono text-xl font-bold text-[#171717]">
            {formatPeso(totals.total)}
          </span>
        </div>
      </div>

      <Button
        variant="primary"
        size="lg"
        disabled={cartItems.length === 0}
        onClick={function handleCheckout() {
          setMobileCartOpen(false);
          openCheckoutModal();
        }}
        className="w-full justify-between px-5 py-3.5 text-base"
      >
        <span>Checkout</span>
        <span className="font-mono font-bold">{formatPeso(totals.total)}</span>
      </Button>

      <PaymentMethodToggle
        paymentMethod={paymentMethod}
        onChange={handlePaymentMethodChange}
        allowCredit={capabilities.customer_credit}
      />
    </div>
  );

  let mobileCartBar = null;
  if (cartItems.length > 0) {
    let mobileButtonClass =
      "btn-glossy btn-glossy-primary flex w-full items-center justify-between rounded-xl bg-[#B9F36B] hover:bg-[#A8E65A] px-4 py-3 font-semibold text-[#171717] shadow-xs active:scale-[0.99] cursor-pointer transition-all";
    if (cartBadgeBumping) {
      mobileButtonClass = mobileButtonClass + " scale-[1.03]";
    }

    let mobileBadgeClass = "font-mono transition-transform duration-200 inline-block";
    if (cartBadgeBumping) {
      mobileBadgeClass = mobileBadgeClass + " scale-125 font-bold";
    }

    mobileCartBar = (
      <div className="fixed bottom-16 left-0 right-0 z-30 border-t border-[#E9E9E9] bg-white/95 p-3 backdrop-blur md:hidden">
        <button
          data-cart-target="mobile-bar"
          type="button"
          onClick={function openMobileCart() {
            setMobileCartOpen(true);
          }}
          className={mobileButtonClass}
        >
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5" />
            <span>
              Cart (<span className={mobileBadgeClass}>{cartItems.length}</span>)
            </span>
          </div>
          <span className="font-mono text-sm font-bold">{formatPeso(totals.total)} →</span>
        </button>
      </div>
    );
  }

  let cartErrorBanner = null;
  if (errorBanner) {
    cartErrorBanner = (
      <ErrorBanner
        message={errorBanner}
        onDismiss={function dismissCartError() {
          setErrorBanner("");
        }}
        className="mb-2"
      />
    );
  }

  let mobileCartModal = (
    <Modal
      open={mobileCartOpen}
      onClose={function closeMobileCart() {
        setMobileCartOpen(false);
        setErrorBanner("");
      }}
      title={"Current Sale (" + String(cartItems.length) + ")"}
      size="md"
    >
      <div className="flex flex-col space-y-4">
        {cartErrorBanner}
        <div className="flex items-center justify-between pb-2 border-b border-[#E9E9E9]">
          <span className="text-xs text-[#777777]">
            <span className="font-mono">{cartItems.length}</span> item(s) in cart
          </span>
          <button
            type="button"
            disabled={cartItems.length === 0}
            onClick={handleRequestClearCart}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#777777] hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Cart</span>
          </button>
        </div>
        <div className="max-h-[45vh] overflow-y-auto divide-y divide-[#E9E9E9] pr-1">
          {cartListContent}
        </div>
        {cartFooterContent}
      </div>
    </Modal>
  );

  let shiftButton = null;
  const isCashDrawerEnabled = Boolean(
    props.cashDrawerEnabled !== false &&
      (!props.capabilities || props.capabilities.cash_drawer !== false)
  );
  if (isCashDrawerEnabled && props.onOpenShiftModal) {
    let shiftBadgeText = "Open Shift";
    let shiftIconClass = "text-amber-500";
    if (props.activeShift) {
      shiftBadgeText = "Shift Active";
      shiftIconClass = "text-emerald-600";
    }
    shiftButton = (
      <button
        type="button"
        onClick={props.onOpenShiftModal}
        className="btn-glossy btn-glossy-secondary flex h-11 items-center gap-2 rounded-xl border border-[#E9E9E9] bg-white px-3.5 text-xs font-medium text-[#171717] hover:bg-[#EEEEED] cursor-pointer shadow-xs shrink-0 transition-colors"
        title="Cash Drawer & Shift Reconciliation"
      >
        <Wallet className={"h-4 w-4 " + shiftIconClass} />
        <span className="hidden sm:inline">{shiftBadgeText}</span>
      </button>
    );
  }

  let rightSideCartPanel = null;
  if (cartCollapsed) {
    let itemUnitLabel = "items";
    if (cartItems.length === 1) {
      itemUnitLabel = "item";
    }

    let badgeCounter = null;
    if (cartItems.length > 0) {
      let badgeCounterClass =
        "absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 font-mono text-3xs font-bold shadow-xs transition-all duration-200 ease-in-out";
      if (cartBadgeBumping) {
        badgeCounterClass = badgeCounterClass + " scale-125 bg-[#B9F36B] text-[#171717]";
      } else {
        badgeCounterClass = badgeCounterClass + " bg-[#171717] text-white";
      }
      badgeCounter = (
        <span className={badgeCounterClass}>
          {cartItems.length}
        </span>
      );
    }

    let collapsedBadgeClass =
      "relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-[#EEEEED] text-[#171717] hover:bg-[#E2E2E1] transition-all";
    if (cartBadgeBumping) {
      collapsedBadgeClass = collapsedBadgeClass + " scale-110 ring-2 ring-[#B9F36B]";
    }

    rightSideCartPanel = (
      <aside
        className="hidden md:flex w-16 sm:w-20 shrink-0 flex-col justify-between border-l border-[#E9E9E9] bg-white py-4 transition-all duration-200 ease-in-out select-none"
        aria-label="Collapsed Cart Summary"
      >
        {/* Top: Expand Toggle & Icon Badge */}
        <div className="flex flex-col items-center gap-3 px-2">
          <button
            type="button"
            onClick={function expandCart() {
              setCartCollapsed(false);
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E9E9E9] bg-white text-[#171717] hover:bg-[#EEEEED] cursor-pointer shadow-xs transition-colors"
            title="Expand Cart Panel"
            aria-label="Expand Cart Panel"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div
            data-cart-target="desktop-collapsed"
            onClick={function expandOnBadgeClick() {
              setCartCollapsed(false);
            }}
            className={collapsedBadgeClass}
            title={String(cartItems.length) + " item(s) in cart"}
          >
            <ShoppingBag className="h-5 w-5" />
            {badgeCounter}
          </div>
        </div>

        {/* Middle: Compact Summary (Item Count & Total) */}
        <div
          onClick={function expandOnSummaryClick() {
            setCartCollapsed(false);
          }}
          className="flex flex-col items-center gap-1 px-1 py-3 text-center cursor-pointer hover:bg-[#F5F5F4] rounded-xl mx-1 transition-colors"
          title="Click to expand cart details"
        >
          <span className="text-3xs font-semibold uppercase tracking-wider text-[#777777]">
            {cartItems.length} {itemUnitLabel}
          </span>
          <span
            className="font-mono text-xs font-bold text-[#171717] break-all px-0.5"
            title={"Total: " + formatPeso(totals.total)}
          >
            {formatCompactPeso(totals.total)}
          </span>
        </div>

        {/* Bottom: Quick Pay Trigger */}
        <div className="flex flex-col items-center gap-2 px-2">
          <button
            type="button"
            onClick={openCheckoutModal}
            disabled={cartItems.length === 0}
            className="btn-glossy btn-glossy-primary flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-xl bg-[#B9F36B] hover:bg-[#A8E65A] text-[#171717] shadow-xs disabled:opacity-30 disabled:pointer-events-none cursor-pointer active:scale-95 transition-all"
            title="Proceed to Checkout"
            aria-label="Proceed to Checkout"
          >
            <span className="font-mono text-xs font-bold uppercase tracking-tight">Pay</span>
          </button>
        </div>
      </aside>
    );
  } else {
    let expandedTitleClass = "text-base font-semibold text-[#171717] transition-transform duration-200";
    if (cartBadgeBumping) {
      expandedTitleClass = expandedTitleClass + " scale-105";
    }

    let expandedBadgeClass = "font-mono transition-transform duration-200 inline-block";
    if (cartBadgeBumping) {
      expandedBadgeClass = expandedBadgeClass + " scale-125 text-[#171717] font-bold";
    }

    rightSideCartPanel = (
      <aside className="hidden md:flex w-72 lg:w-80 xl:w-96 shrink-0 flex-col border-l border-[#E9E9E9] bg-white transition-all duration-200 ease-in-out">
        <div className="flex items-center justify-between border-b border-[#E9E9E9] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={function collapseCart() {
                setCartCollapsed(true);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#777777] hover:bg-[#EEEEED] hover:text-[#171717] cursor-pointer transition-colors"
              title="Collapse Cart Panel"
              aria-label="Collapse Cart Panel"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <h2
              data-cart-target="desktop-expanded"
              className={expandedTitleClass}
            >
              Current Sale (<span className={expandedBadgeClass}>{cartItems.length}</span>)
            </h2>
          </div>
          <button
            type="button"
            disabled={cartItems.length === 0}
            onClick={handleRequestClearCart}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#777777] hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
            title="Clear all items in cart"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E9E9E9] px-5">
          {cartListContent}
        </div>

        <div className="border-t border-[#E9E9E9] p-5">
          {cartFooterContent}
        </div>
      </aside>
    );
  }

  let productGridWrapperClass = "@container flex-1 overflow-y-auto pr-1";
  if (cartItems.length > 0) {
    productGridWrapperClass = productGridWrapperClass + " pb-20 md:pb-0";
  }

  return (
    <div className="flex h-full flex-1 overflow-hidden bg-[#F5F5F4]">
      {/* Center Catalog Workspace */}
      <div className="flex flex-1 flex-col overflow-hidden p-4 sm:p-6 lg:p-7">
        <PageHeader
          title="Point of Sale"
          subtitle={getPageDescription("pos")}
          stackOnMobile={false}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            {shiftButton}

            <button
              type="button"
              onClick={function openLowStock() {
                setLowStockModalOpen(true);
              }}
              className="btn-glossy btn-glossy-secondary relative flex h-11 w-11 items-center justify-center rounded-xl border border-[#E9E9E9] bg-white text-[#777777] hover:bg-[#EEEEED] hover:text-[#171717] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#171717] cursor-pointer shrink-0 transition-colors"
              title="Low Stock Alerts"
              aria-label="Low Stock Alerts"
            >
              <Bell className="h-4 w-4" />
              {lowStockBadge}
            </button>

          </div>
        </PageHeader>

        {isCashDrawerEnabled && props.onOpenShiftModal && !props.activeShift && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <span>No cash drawer shift is open. Open a shift before accepting cash payments.</span>
            <Button variant="secondary" size="sm" onClick={props.onOpenShiftModal}>
              Open Shift
            </Button>
          </div>
        )}

        {/* Top Search Bar */}
        <div className="mb-4">
          <SearchInput
            inputRef={searchInputRef}
            value={searchQuery}
            onChange={setSearchQuery}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search by product or scan barcode..."
            shortcutHint="Ctrl K"
          />
        </div>

        {errorElement}

        {/* Category Filter Pills */}
        <CategoryFilterChips
          categories={categories}
          selectedCategoryId={selectedCategoryId}
          onSelectCategory={handleSelectCategory}
        />

        {/* Product Grid */}
        <div className={productGridWrapperClass}>
          {productGridContent}
        </div>
      </div>

      {/* Right Current Sale Cart Panel (Desktop & Tablet Collapsible) */}
      {rightSideCartPanel}

      {mobileCartBar}
      {mobileCartModal}

      {/* Selling Option / Tingi Picker Modal */}
      <PosOptionPickerModal
        pickerState={pickerState}
        errorBanner={errorBanner}
        capabilities={capabilities}
        customPesoInput={customPesoInput}
        cartItems={cartItems}
        selectedOptionId={selectedOptionId}
        pendingSourceRect={pendingSourceRect}
        onErrorBannerChange={setErrorBanner}
        onPickerStateChange={setPickerState}
        onCustomPesoInputChange={setCustomPesoInput}
        onSelectedOptionIdChange={setSelectedOptionId}
        onAddItemToCart={addItemToCart}
        onIsPickerOptionAvailable={isPickerOptionAvailable}
        onClose={function closePicker() {
          setPickerState(null);
        }}
      />

      {/* Order Discount Modal */}
      <Modal
        open={discountModalOpen}
        onClose={function closeDiscount() {
          setDiscountModalOpen(false);
        }}
        title="Apply Order Discount"
        size="sm"
      >
        <form
          onSubmit={function saveDiscount(event) {
            event.preventDefault();
            const parsed = Number(discountDraft);
            if (!Number.isFinite(parsed) || parsed < 0) {
              setOrderDiscount(0);
            } else {
              setOrderDiscount(parsed);
            }
            setDiscountModalOpen(false);
          }}
          className="space-y-5"
        >
          <ErrorBanner message={errorBanner} />
          <Input
            label="Discount Amount (₱)"
            type="number"
            step="0.01"
            min="0"
            value={discountDraft}
            onChange={function onChange(event) {
              setDiscountDraft(event.target.value);
            }}
            placeholder="0.00"
          />
          <FormActions
            onCancel={function cancel() {
              setDiscountModalOpen(false);
            }}
            confirmLabel="Apply"
            className="pt-1"
          />
        </form>
      </Modal>

      {/* Low Stock Alerts Modal */}
      <Modal
        open={lowStockModalOpen}
        onClose={function closeLowStock() {
          setLowStockModalOpen(false);
        }}
        title="Low Stock Alerts"
      >
        {lowStockBody}
      </Modal>

      {/* Checkout Payment Modal */}
      <PosCheckoutModal
        open={checkoutModalOpen}
        onClose={closeCheckoutModal}
        paymentMethod={paymentMethod}
        onPaymentMethodChange={handlePaymentMethodChange}
        items={cartItems}
        subtotal={totals.subtotal}
        discount={totals.discount}
        total={totals.total}
        amountPaid={amountPaidInput}
        onAmountPaidChange={setAmountPaidInput}
        customerId={customerIdInput}
        onCustomerIdChange={setCustomerIdInput}
        changePreview={changePreview}
        submitting={submittingSale}
        paymentStage={paymentStage}
        confirmedSale={pendingReceipt && pendingReceipt.sale}
        onViewReceipt={function handleViewReceiptNow() {
          finishPaymentConfirmation(pendingReceipt);
        }}
        errorMessage={errorBanner}
        onSubmit={handleCompleteSale}
        customers={customers}
        allowCredit={capabilities.customer_credit}
        onCustomerCreated={function handleCustomerCreated(newCustomer) {
          setCustomers(function updateCustomers(previous) {
            const nextList = [newCustomer];
            for (let index = 0; index < previous.length; index++) {
              if (previous[index].customer_id !== newCustomer.customer_id) {
                nextList.push(previous[index]);
              }
            }
            return nextList;
          });
          setCustomerIdInput(newCustomer.customer_id);
          if (capabilities.customer_credit) {
            listCustomers().then(function syncCustomers(freshList) {
              if (isMounted.current && Array.isArray(freshList)) {
                setCustomers(freshList);
              }
            }).catch(function ignoreRefreshError() {});
          }
        }}
      />

      {/* Clear Cart Confirmation Modal */}
      <Modal
        open={clearConfirmOpen}
        onClose={function closeClearConfirm() {
          setClearConfirmOpen(false);
        }}
        title="Clear Current Sale"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-[#777777]">
            Are you sure you want to clear all{" "}
            <span className="font-semibold text-[#171717] font-mono">
              {cartItems.length}
            </span>{" "}
            item(s) from the current sale? Any applied discounts will also be removed.
          </p>
          <FormActions
            onCancel={function cancelClear() {
              setClearConfirmOpen(false);
            }}
            confirmType="button"
            confirmVariant="danger"
            confirmLabel="Clear Cart"
            onConfirm={clearCart}
          />
        </div>
      </Modal>

      {/* Receipt Preview Modal */}
      <Modal
        open={completedReceipt !== null}
        onClose={function closeReceipt() {
          setCompletedReceipt(null);
        }}
        title="Sale Completed"
        size="sm"
      >
        {receiptBody}
      </Modal>

      {/* Fly-to-Cart Animation Overlays */}
      {activeFlyers.map(function renderFlyer(flyer) {
        return (
          <FlyToCartOverlay
            key={flyer.id}
            activeFlyer={flyer}
            onComplete={handleFlyerComplete}
          />
        );
      })}
    </div>
  );
}
