import { useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpDown,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload
} from "lucide-react";
import { api } from "../api.js";
import { exportToCsv } from "../export.js";
import { DEFAULT_CAPABILITIES } from "../navigation.js";
import {
  formatPeso,
  formatQuantityWithUnit,
  getManilaIsoDateOffset
} from "../format.js";
import {
  buildRestockListRows,
  COMMON_BASE_UNITS,
  filterProducts,
  getStockLevel,
  STOCK_LEVELS,
  validateImageUrl
} from "../products.js";
import { Badge } from "../components/Badge.jsx";
import { Button } from "../components/Button.jsx";
import { CategoryFilterChips } from "../components/CategoryFilterChips.jsx";
import { DataTable } from "../components/DataTable.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { FilterPill } from "../components/FilterPill.jsx";

import { Modal } from "../components/Modal.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PageLayout } from "../components/PageLayout.jsx";
import { ProductThumb } from "../components/ProductThumb.jsx";
import { SearchInput } from "../components/SearchInput.jsx";
import { TableEmptyRow } from "../components/TableEmptyRow.jsx";
import { InventoryStockInModal } from "../components/InventoryStockInModal.jsx";
import { InventoryAdjustModal } from "../components/InventoryAdjustModal.jsx";
import { InventoryCategoryModal } from "../components/InventoryCategoryModal.jsx";
import { InventoryDeleteModal } from "../components/InventoryDeleteModal.jsx";
import { InventoryOptionsModal } from "../components/InventoryOptionsModal.jsx";
import { InventoryProductModal } from "../components/InventoryProductModal.jsx";
import { InventoryImportModal } from "../components/InventoryImportModal.jsx";
import { Skeleton } from "../components/Skeleton.jsx";
import { useDelayedSkeleton } from "../use-delayed-skeleton.js";

const PRODUCT_PAGE_SIZE = 200;


function createEmptyProductForm() {
  return {
    product_id: null,
    product_name: "",
    barcode: "",
    category_id: "",
    base_unit: "Piece (pc)",
    current_stock: "0",
    cost_price: "0",
    selling_price: "",
    reorder_level: "5",
    allow_custom_amount: false,
    is_active: true
  };
}

function validateProductFormField(fieldName, value, form) {
  if (fieldName === "product_name") {
    if (!value || typeof value !== "string" || value.trim().length === 0) {
      return "Product name is required";
    }
    return "";
  }

  if (fieldName === "base_unit") {
    if (!value || typeof value !== "string" || value.trim().length === 0) {
      return "Base unit is required";
    }
    return "";
  }

  if (fieldName === "cost_price") {
    if (value === "" || value === null || value === undefined) {
      return "Cost price is required";
    }
    const costNumber = Number(value);
    if (!Number.isFinite(costNumber) || costNumber < 0) {
      return "Cost price cannot be negative";
    }
    return "";
  }

  if (fieldName === "selling_price") {
    if (value === "" || value === null || value === undefined) {
      return "Selling price is required";
    }
    const priceNumber = Number(value);
    if (!Number.isFinite(priceNumber) || priceNumber <= 0) {
      return "Selling price must be greater than ₱0.00";
    }
    return "";
  }

  if (fieldName === "current_stock") {
    if (value !== "" && value !== null && value !== undefined) {
      const stockNumber = Number(value);
      if (!Number.isFinite(stockNumber) || stockNumber < 0) {
        return "Initial stock cannot be negative";
      }
    }
    return "";
  }

  if (fieldName === "reorder_level") {
    if (value !== "" && value !== null && value !== undefined) {
      const reorderNumber = Number(value);
      if (!Number.isFinite(reorderNumber) || reorderNumber < 0) {
        return "Reorder level cannot be negative";
      }
    }
    return "";
  }

  return "";
}

export function validateProductImageFile(file) {
  if (!file) {
    return "Please select an image file";
  }
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedTypes.includes(file.type)) {
    return "Image must be JPEG, PNG, or WebP";
  }
  if (file.size > 2 * 1024 * 1024) {
    return "Image must be 2 MB or smaller";
  }
  return "";
}

function getStockBadgeTone(product) {
  const stockLevel = getStockLevel(product);
  if (stockLevel === STOCK_LEVELS.OUT) {
    return "red";
  }
  if (stockLevel === STOCK_LEVELS.LOW) {
    return "amber";
  }
  return "dark";
}

export function InventoryPage(props) {
  const canWrite = !props.currentUser || props.currentUser.role === "OWNER";
  const capabilities = props.capabilities || DEFAULT_CAPABILITIES;
  const pendingWrite = useRef(false);
  const savedProductForm = useRef(null);
  const isMounted = useRef(false);
  const loadVersion = useRef(0);
  const [products, setProducts] = useState([]);
  const [hasLoadedInventory, setHasLoadedInventory] = useState(false);
  const [inventoryLoadFailed, setInventoryLoadFailed] = useState(false);
  const inventoryIsLoading = !hasLoadedInventory && !inventoryLoadFailed;
  const showInventorySkeleton =
    useDelayedSkeleton(inventoryIsLoading) && inventoryIsLoading;
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [units, setUnits] = useState(COMMON_BASE_UNITS);
  const [selectedCategoryId, setSelectedCategoryId] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [modalError, setModalError] = useState("");
  const [dataMenuOpen, setDataMenuOpen] = useState(false);
  const dataMenuRef = useRef(null);

  useEffect(function bindDataMenuOutside() {
    if (!dataMenuOpen) {
      return;
    }
    function onKeyDown(event) {
      if (event.key === "Escape") {
        setDataMenuOpen(false);
      }
    }
    function onMouseDown(event) {
      if (dataMenuRef.current && !dataMenuRef.current.contains(event.target)) {
        setDataMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    return function cleanup() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, [dataMenuOpen]);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [successBanner, setSuccessBanner] = useState("");

  // Add / Edit product modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [productForm, setProductForm] = useState(createEmptyProductForm());
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState(null);
  const [imageSourceMode, setImageSourceMode] = useState("file");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [imageUrlStatus, setImageUrlStatus] = useState("idle");
  const [imageUrlError, setImageUrlError] = useState("");
  const [existingImageUrl, setExistingImageUrl] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [touchedFields, setTouchedFields] = useState({});
  const [savingProduct, setSavingProduct] = useState(false);
  const [savingStock, setSavingStock] = useState(false);

  // Category modal
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [categoryNameInput, setCategoryNameInput] = useState("");

  // Selling options modal
  const [optionsModalProduct, setOptionsModalProduct] = useState(null);
  const [productOptions, setProductOptions] = useState([]);
  const [optionName, setOptionName] = useState("");
  const [optionBarcode, setOptionBarcode] = useState("");
  const [optionQty, setOptionQty] = useState("");
  const [optionPrice, setOptionPrice] = useState("");

  // Stock-In modal
  const [stockInProduct, setStockInProduct] = useState(null);
  const [stockInOptions, setStockInOptions] = useState([]);
  const [stockInOptionId, setStockInOptionId] = useState("");
  const [stockInSupplierId, setStockInSupplierId] = useState("");
  const [stockInQty, setStockInQty] = useState("1");
  const [stockInUnitCost, setStockInUnitCost] = useState("");
  const [stockInRef, setStockInRef] = useState("");

  // Adjust Stock modal
  const [adjustProduct, setAdjustProduct] = useState(null);
  const [adjustType, setAdjustType] = useState("DAMAGED");
  const [adjustQty, setAdjustQty] = useState("");
  const [adjustRemarks, setAdjustRemarks] = useState("");

  // Delete product confirmation
  const [deleteConfirmProduct, setDeleteConfirmProduct] = useState(null);

  // Grouped actions dropdown menu
  const [actionMenu, setActionMenu] = useState(null);

  useEffect(function bindActionMenuEscape() {
    if (!actionMenu) {
      return;
    }
    function onKeyDown(event) {
      if (event.key === "Escape") {
        setActionMenu(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return function cleanup() {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [actionMenu]);

  function toggleActionMenu(event, product) {
    event.stopPropagation();
    if (actionMenu && actionMenu.product.product_id === product.product_id) {
      setActionMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    let topPos = rect.bottom + 4;
    if (typeof window !== "undefined") {
      if (rect.bottom + 190 > window.innerHeight) {
        topPos = Math.max(8, rect.top - 190);
      }
    }
    let rightPos = 8;
    if (typeof window !== "undefined") {
      rightPos = Math.max(8, window.innerWidth - rect.right);
    }
    setActionMenu({
      product: product,
      top: topPos,
      right: rightPos
    });
  }

  async function loadAll() {
    loadVersion.current = loadVersion.current + 1;
    const currentLoad = loadVersion.current;
    setErrorBanner("");
    setInventoryLoadFailed(false);
    try {
      let categoriesPromise = Promise.resolve([]);
      let suppliersPromise = Promise.resolve([]);
      if (capabilities.catalog_extras) {
        categoriesPromise = api.listCategories();
        suppliersPromise = api.listSuppliers();
      }
      const results = await Promise.all([
        api.listProducts({ limit: PRODUCT_PAGE_SIZE, offset: 0 }),
        categoriesPromise,
        suppliersPromise,
        api.listUnits().catch(function handleUnitsError() {
          return null;
        })
      ]);
      if (!isMounted.current || currentLoad !== loadVersion.current) {
        return;
      }
      let allProducts = [];
      let productPage = results[0];
      let productOffset = 0;
      while (productPage.length === PRODUCT_PAGE_SIZE) {
        allProducts = allProducts.concat(productPage);
        productOffset = productOffset + productPage.length;
        productPage = await api.listProducts({ limit: PRODUCT_PAGE_SIZE, offset: productOffset });
        if (!isMounted.current || currentLoad !== loadVersion.current) {
          return;
        }
      }
      allProducts = allProducts.concat(productPage);
      setProducts(allProducts);
      setHasLoadedInventory(true);
      setCategories(results[1]);
      setSuppliers(results[2]);
      if (results[3] && Array.isArray(results[3]) && results[3].length > 0) {
        const unitNames = [];
        for (let unitIndex = 0; unitIndex < results[3].length; unitIndex = unitIndex + 1) {
          unitNames.push(results[3][unitIndex].unit_name);
        }
        setUnits(unitNames);
      }
    } catch (error) {
      if (isMounted.current && currentLoad === loadVersion.current) {
        if (!hasLoadedInventory) {
          setInventoryLoadFailed(true);
        }
        setErrorBanner(error.message);
      }
    }
  }

  useEffect(function init() {
    isMounted.current = true;
    loadAll();
    return function cleanup() {
      isMounted.current = false;
      loadVersion.current = loadVersion.current + 1;
    };
  }, []);

  useEffect(
    function syncImagePreview() {
      if (!imageFile) {
        setImagePreviewUrl(null);
        return;
      }
      let objectUrl = null;
      if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
        try {
          objectUrl = URL.createObjectURL(imageFile);
          setImagePreviewUrl(objectUrl);
        } catch (err) {
          setImagePreviewUrl(null);
        }
      }
      return function cleanup() {
        if (objectUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch (err) {
            // ignore error in mock environment
          }
        }
      };
    },
    [imageFile]
  );

  function updateProductField(fieldName, value) {
    setProductForm(function update(previous) {
      const copy = Object.assign({}, previous);
      copy[fieldName] = value;
      return copy;
    });
  }

  function handleImageFileSelection(event) {
    const file = event.target.files && event.target.files[0];
    const validationError = validateProductImageFile(file);
    if (validationError) {
      setImageFile(null);
      setModalError(validationError);
      event.target.value = "";
      return;
    }
    setModalError("");
    setImageFile(file);
  }

  function handleProductFieldChange(fieldName, value) {
    updateProductField(fieldName, value);
    if (touchedFields[fieldName]) {
      const updatedForm = Object.assign({}, productForm);
      updatedForm[fieldName] = value;
      const error = validateProductFormField(fieldName, value, updatedForm);
      setFieldErrors(function updateErrors(prev) {
        const next = Object.assign({}, prev);
        if (error) {
          next[fieldName] = error;
        } else {
          delete next[fieldName];
        }
        return next;
      });
    }
  }

  function handleProductFieldBlur(fieldName) {
    setTouchedFields(function markTouched(prev) {
      const next = Object.assign({}, prev);
      next[fieldName] = true;
      return next;
    });
    const error = validateProductFormField(fieldName, productForm[fieldName], productForm);
    setFieldErrors(function updateErrors(prev) {
      const next = Object.assign({}, prev);
      if (error) {
        next[fieldName] = error;
      } else {
        delete next[fieldName];
      }
      return next;
    });
  }

  function openCreateProduct() {
    setErrorBanner("");
    setModalError("");
    setFieldErrors({});
    setTouchedFields({});
    savedProductForm.current = null;
    setProductForm(createEmptyProductForm());
    setImageFile(null);
    setImagePreviewUrl(null);
    setImageSourceMode("file");
    setImageUrlInput("");
    setImageUrlStatus("idle");
    setImageUrlError("");
    setExistingImageUrl(null);
    setProductModalOpen(true);
  }

  function openEditProduct(product) {
    setErrorBanner("");
    setModalError("");
    setFieldErrors({});
    setTouchedFields({});
    savedProductForm.current = null;
    let categoryIdValue = "";
    if (product.category_id) {
      categoryIdValue = product.category_id;
    }
    let barcodeValue = "";
    if (product.barcode) {
      barcodeValue = product.barcode;
    }
    setProductForm({
      product_id: product.product_id,
      product_name: product.product_name,
      barcode: barcodeValue,
      category_id: categoryIdValue,
      base_unit: product.base_unit,
      current_stock: String(product.current_stock),
      cost_price: String(product.cost_price),
      selling_price: String(product.selling_price),
      reorder_level: String(product.reorder_level),
      allow_custom_amount: product.allow_custom_amount,
      is_active: product.is_active
    });
    setImageFile(null);
    setImagePreviewUrl(null);
    setImageUrlError("");
    if (product.image_url) {
      setExistingImageUrl(product.image_url);
      if (product.image_url.startsWith("http://") || product.image_url.startsWith("https://")) {
        setImageSourceMode("url");
        setImageUrlInput(product.image_url);
        setImageUrlStatus("loaded");
      } else {
        setImageSourceMode("file");
        setImageUrlInput("");
        setImageUrlStatus("idle");
      }
    } else {
      setExistingImageUrl(null);
      setImageSourceMode("file");
      setImageUrlInput("");
      setImageUrlStatus("idle");
    }
    setProductModalOpen(true);
  }

  function handleImageUrlChange(value) {
    setImageUrlInput(value);
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      setImageUrlStatus("idle");
      setImageUrlError("");
      setFieldErrors(function updateErrors(prev) {
        const next = Object.assign({}, prev);
        delete next.image_url;
        return next;
      });
      return;
    }
    const validationError = validateImageUrl(trimmed);
    if (validationError) {
      setImageUrlStatus("error");
      setImageUrlError(validationError);
      setFieldErrors(function updateErrors(prev) {
        const next = Object.assign({}, prev);
        next.image_url = validationError;
        return next;
      });
    } else {
      setImageUrlStatus("loading");
      setImageUrlError("");
      setFieldErrors(function updateErrors(prev) {
        const next = Object.assign({}, prev);
        delete next.image_url;
        return next;
      });
    }
  }

  async function handleSaveProduct(event) {
    event.preventDefault();
    if (pendingWrite.current) {
      return;
    }

    const newErrors = {};
    const nameError = validateProductFormField("product_name", productForm.product_name, productForm);
    if (nameError) {
      newErrors.product_name = nameError;
    }

    if (productForm.selling_price !== "") {
      const priceError = validateProductFormField("selling_price", productForm.selling_price, productForm);
      if (priceError) {
        newErrors.selling_price = priceError;
      }
    } else if (touchedFields.selling_price) {
      newErrors.selling_price = "Selling price is required";
    }

    if (productForm.cost_price !== "") {
      const costError = validateProductFormField("cost_price", productForm.cost_price, productForm);
      if (costError) {
        newErrors.cost_price = costError;
      }
    }

    if (productForm.current_stock !== "") {
      const stockError = validateProductFormField("current_stock", productForm.current_stock, productForm);
      if (stockError) {
        newErrors.current_stock = stockError;
      }
    }

    if (productForm.reorder_level !== "") {
      const reorderError = validateProductFormField("reorder_level", productForm.reorder_level, productForm);
      if (reorderError) {
        newErrors.reorder_level = reorderError;
      }
    }

    if (imageSourceMode === "url" && imageUrlInput.trim().length > 0) {
      const urlValidationError = validateImageUrl(imageUrlInput.trim());
      if (urlValidationError) {
        newErrors.image_url = urlValidationError;
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setFieldErrors(newErrors);
      setTouchedFields({
        product_name: true,
        selling_price: true,
        cost_price: true,
        current_stock: true,
        reorder_level: true
      });
      return;
    }

    pendingWrite.current = true;
    setSavingProduct(true);
    setModalError("");

    try {
      let categoryId = null;
      if (productForm.category_id.trim().length > 0) {
        categoryId = productForm.category_id.trim();
      }
      let barcode = null;
      if (productForm.barcode.trim().length > 0) {
        barcode = productForm.barcode.trim();
      }

      const payload = {
        product_name: productForm.product_name,
        barcode: barcode,
        category_id: categoryId,
        base_unit: productForm.base_unit,
        cost_price: Number(productForm.cost_price),
        selling_price: Number(productForm.selling_price),
        reorder_level: Number(productForm.reorder_level),
        allow_custom_amount: productForm.allow_custom_amount,
        is_active: productForm.is_active
      };

      let productId = productForm.product_id;
      if (productForm !== savedProductForm.current) {
        if (productId) {
          await api.updateProduct(productId, payload);
          savedProductForm.current = productForm;
        } else {
          payload.current_stock = Number(productForm.current_stock);
          const savedProduct = await api.createProduct(payload);
          productId = savedProduct.product_id;
          const savedForm = Object.assign({}, productForm, { product_id: productId });
          savedProductForm.current = savedForm;
          setProductForm(savedForm);
        }
      }

      if (imageSourceMode === "url" && imageUrlInput.trim().length > 0) {
        try {
          await api.saveProductImageUrl(productId, imageUrlInput.trim());
        } catch (error) {
          setModalError("Product saved, but image download failed: " + error.message);
          await loadAll();
          return;
        }
      } else if (imageSourceMode === "file" && imageFile) {
        try {
          await api.uploadProductImage(productId, imageFile);
        } catch (error) {
          setModalError("Product saved. Image upload failed: " + error.message);
          await loadAll();
          return;
        }
      } else if (productForm.product_id && !existingImageUrl && !imageFile && !imageUrlInput.trim()) {
        try {
          await api.updateProduct(productId, { image_url: null });
        } catch (error) {
          // ignore clear error
        }
      }

      setProductModalOpen(false);
      setFieldErrors({});
      setTouchedFields({});
      await loadAll();
    } catch (error) {
      setModalError(error.message);
    } finally {
      pendingWrite.current = false;
      setSavingProduct(false);
    }
  }

  async function handleDeleteProduct(product) {
    setErrorBanner("");
    try {
      await api.deleteProduct(product.product_id);
      await loadAll();
    } catch (error) {
      setErrorBanner(error.message);
    }
  }

  async function handleCreateCategory(event) {
    event.preventDefault();
    setModalError("");
    const categoryName = categoryNameInput.trim();
    if (categoryName.length === 0) {
      setModalError("Category name is required");
      return;
    }
    try {
      await api.createCategory({ category_name: categoryName });
      setCategoryNameInput("");
      setCategoryModalOpen(false);
      await loadAll();
    } catch (error) {
      setModalError(error.message);
    }
  }

  async function openOptionsModal(product) {
    setErrorBanner("");
    setModalError("");
    setOptionName("");
    setOptionBarcode("");
    setOptionQty("");
    setOptionPrice("");
    try {
      const list = await api.listSellingOptions(product.product_id);
      setProductOptions(list);
      setOptionsModalProduct(product);
    } catch (error) {
      setErrorBanner(error.message);
    }
  }

  async function handleAddOption(event) {
    event.preventDefault();
    if (!optionsModalProduct) {
      return;
    }
    setModalError("");
    const optionNameValue = optionName.trim();
    const optionQuantity = Number(optionQty);
    const optionPriceValue = Number(optionPrice);
    if (optionNameValue.length === 0) {
      setModalError("Option name is required");
      return;
    }
    if (!Number.isFinite(optionQuantity) || optionQuantity <= 0) {
      setModalError("Option quantity must be greater than zero");
      return;
    }
    if (!Number.isFinite(optionPriceValue) || optionPriceValue <= 0) {
      setModalError("Option price must be greater than ₱0.00");
      return;
    }
    try {
      let barcode = null;
      if (optionBarcode.trim().length > 0) {
        barcode = optionBarcode.trim();
      }
      await api.createSellingOption(optionsModalProduct.product_id, {
        option_name: optionNameValue,
        barcode: barcode,
        quantity: optionQuantity,
        price: optionPriceValue
      });
      const updatedList = await api.listSellingOptions(optionsModalProduct.product_id);
      setProductOptions(updatedList);
      setOptionName("");
      setOptionBarcode("");
      setOptionQty("");
      setOptionPrice("");
    } catch (error) {
      setModalError(error.message);
    }
  }

  async function openStockInModal(product) {
    setErrorBanner("");
    setModalError("");
    setStockInOptionId("");
    setStockInSupplierId("");
    setStockInQty("1");
    setStockInUnitCost(String(product.cost_price));
    setStockInRef("");
    try {
      const list = await api.listSellingOptions(product.product_id);
      setStockInOptions(list);
      setStockInProduct(product);
    } catch (error) {
      setErrorBanner(error.message);
    }
  }

  async function saveStock(write, close) {
    if (pendingWrite.current) {
      return;
    }
    pendingWrite.current = true;
    setSavingStock(true);
    setModalError("");
    try {
      await write();
      close();
      await loadAll();
    } catch (error) {
      setModalError(error.message);
    } finally {
      pendingWrite.current = false;
      setSavingStock(false);
    }
  }

  async function handleStockIn(event) {
    event.preventDefault();
    if (!stockInProduct) {
      return;
    }
    const quantity = Number(stockInQty);
    const unitCost = Number(stockInUnitCost);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setModalError("Stock quantity must be greater than zero");
      return;
    }
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      setModalError("Unit cost cannot be negative");
      return;
    }
    await saveStock(async function writeStockIn() {
      let createdBy = "owner";
      if (props && props.currentUser && props.currentUser.username) {
        createdBy = props.currentUser.username;
      }

      const payload = {
        product_id: stockInProduct.product_id,
        quantity: quantity,
        unit_cost: unitCost,
        created_by: createdBy
      };
      if (stockInOptionId) {
        payload.option_id = stockInOptionId;
      }
      if (stockInSupplierId) {
        payload.supplier_id = stockInSupplierId;
      }
      if (stockInRef.trim().length > 0) {
        payload.reference_number = stockInRef.trim();
      }
      await api.stockIn(payload);
    }, function closeStockIn() {
      setStockInProduct(null);
    });
  }

  function openAdjustModal(product) {
    setErrorBanner("");
    setModalError("");
    setAdjustType("DAMAGED");
    setAdjustQty("");
    setAdjustRemarks("");
    setAdjustProduct(product);
  }

  async function handleAdjustStock(event) {
    event.preventDefault();
    if (!adjustProduct) {
      return;
    }
    const enteredQuantity = Number(adjustQty);
    const remarks = adjustRemarks.trim();
    if (!Number.isFinite(enteredQuantity) || enteredQuantity === 0) {
      setModalError("Adjustment quantity must be a non-zero number");
      return;
    }
    if ((adjustType === "DAMAGED" || adjustType === "EXPIRED") && enteredQuantity < 0) {
      setModalError("Damaged and expired quantities must be positive");
      return;
    }
    if (remarks.length === 0) {
      setModalError("Adjustment remarks are required");
      return;
    }
    await saveStock(async function writeAdjustment() {
      let qtyValue = enteredQuantity;
      if ((adjustType === "DAMAGED" || adjustType === "EXPIRED") && qtyValue > 0) {
        qtyValue = -qtyValue;
      }
      let createdBy = "owner";
      if (props && props.currentUser && props.currentUser.username) {
        createdBy = props.currentUser.username;
      }

      await api.adjustStock({
        product_id: adjustProduct.product_id,
        transaction_type: adjustType,
        quantity: qtyValue,
        remarks: remarks,
        created_by: createdBy
      });
    }, function closeAdjustment() {
      setAdjustProduct(null);
    });
  }

  async function handleToggleOptionActive(option) {
    if (!optionsModalProduct) {
      return;
    }
    setModalError("");
    try {
      await api.updateSellingOption(optionsModalProduct.product_id, option.option_id, {
        is_active: !option.is_active
      });
      const updatedList = await api.listSellingOptions(optionsModalProduct.product_id);
      setProductOptions(updatedList);
    } catch (error) {
      setModalError(error.message);
    }
  }

  let lowStockCount = 0;
  const stockFilteredProducts = [];
  for (let index = 0; index < products.length; index++) {
    const product = products[index];
    const isLowOrOut = getStockLevel(product) !== STOCK_LEVELS.HEALTHY;
    if (isLowOrOut) {
      lowStockCount = lowStockCount + 1;
    }
    if (lowStockOnly && !isLowOrOut) {
      continue;
    }
    if (selectedCategoryId !== "ALL" && product.category_id !== selectedCategoryId) {
      continue;
    }
    stockFilteredProducts.push(product);
  }
  const filteredProducts = filterProducts(stockFilteredProducts, searchQuery);

  const errorElement = <ErrorBanner message={errorBanner} className="mb-4 sm:mb-5" />;

  let emptyProductsMessage = "No products yet.";
  let emptyProductsAction = null;
  let productColumnCount = 5;
  if (canWrite) {
    emptyProductsMessage = "No products yet.";
    productColumnCount = 6;
  }

  if (products.length === 0) {
    if (canWrite) {
      emptyProductsAction = {
        label: "Add Product",
        onClick: openCreateProduct
      };
    }
  } else if (filteredProducts.length === 0) {
    const hasSearch = searchQuery.trim().length > 0;
    const hasCategory = selectedCategoryId !== "ALL";

    if (lowStockOnly && !hasSearch && !hasCategory) {
      emptyProductsMessage = "No products currently meet the low-stock criteria.";
    } else if (hasSearch && !lowStockOnly && !hasCategory) {
      emptyProductsMessage = 'No products matching "' + searchQuery.trim() + '".';
    } else if (hasCategory && !lowStockOnly && !hasSearch) {
      emptyProductsMessage = "No products in this category.";
    } else {
      emptyProductsMessage = "No products match the current filters.";
    }

    let clearLabel = "Clear Filters";
    if (hasSearch && !lowStockOnly && !hasCategory) {
      clearLabel = "Clear Search";
    }
    emptyProductsAction = {
      label: clearLabel,
      variant: "secondary",
      onClick: function clearInventoryFilters() {
        setSearchQuery("");
        setSelectedCategoryId("ALL");
        setLowStockOnly(false);
      }
    };
  }

  let productTableBody = (
    <TableEmptyRow
      colSpan={productColumnCount}
      message={emptyProductsMessage}
      action={emptyProductsAction}
    />
  );
  let mobileCardsContent = (
    <EmptyState
      message={emptyProductsMessage}
      action={emptyProductsAction}
    />
  );
  if (!hasLoadedInventory) {
    if (inventoryLoadFailed) {
      productTableBody = <TableEmptyRow colSpan={productColumnCount} message="Could not load products." />;
      mobileCardsContent = <EmptyState message="Could not load products." />;
    } else if (showInventorySkeleton) {
      const tableRows = [];
      const mobileCards = [];
      for (let rowIndex = 0; rowIndex < 5; rowIndex++) {
        tableRows.push(
          <tr key={rowIndex}>
            <td className="px-5 py-3.5"><Skeleton className="h-14 w-48 max-w-full" /></td>
            <td className="px-5 py-3.5"><Skeleton className="h-4 w-16" /></td>
            <td className="px-5 py-3.5"><Skeleton className="ml-auto h-4 w-16" /></td>
            <td className="px-5 py-3.5"><Skeleton className="ml-auto h-4 w-16" /></td>
            <td className="px-5 py-3.5"><Skeleton className="ml-auto h-6 w-20 rounded-full" /></td>
            {canWrite && <td className="px-5 py-3.5"><Skeleton className="ml-auto h-8 w-24" /></td>}
          </tr>
        );
        mobileCards.push(
          <div key={rowIndex} className="rounded-2xl border border-[#E9E9E9] bg-white p-4 space-y-3">
            <div className="flex items-center gap-3">
              <Skeleton className="h-18 w-18 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="mt-2 h-3 w-1/2" />
                <Skeleton className="mt-2 h-5 w-20 rounded-full" />
              </div>
              <Skeleton className="h-5 w-16" />
            </div>
            {canWrite && <Skeleton className="h-9 w-full rounded-lg" />}
          </div>
        );
      }
      productTableBody = tableRows;
      mobileCardsContent = mobileCards;
    } else {
      productTableBody = null;
      mobileCardsContent = null;
    }
  } else if (filteredProducts.length > 0) {
    productTableBody = filteredProducts.map(function renderRow(product) {
      let barcodeText = "No barcode";
      if (product.barcode) {
        barcodeText = product.barcode;
      }
      let stockBadgeLabel = formatQuantityWithUnit(product.current_stock, product.base_unit);
      if (getStockLevel(product) === STOCK_LEVELS.OUT) {
        stockBadgeLabel = "Out of Stock";
      }
      return (
        <tr key={product.product_id} className="hover:bg-[#EEEEED]/50 transition-colors">
          <td className="px-5 py-3.5">
            <div className="flex items-center gap-3.5">
              <ProductThumb imageUrl={product.image_url} name={product.product_name} size="md" bg="white" noBorder={true} />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[#171717]">{product.product_name}</div>
                <div className="mt-0.5 font-mono text-xs text-[#777777]">{barcodeText}</div>
              </div>
            </div>
          </td>
          <td className="px-5 py-3.5 text-xs text-[#777777] whitespace-nowrap">{product.base_unit}</td>
          <td className="px-5 py-3.5 font-mono text-sm text-[#777777] text-right whitespace-nowrap">
            {formatPeso(product.cost_price)}
          </td>
          <td className="px-5 py-3.5 font-mono text-sm font-semibold text-[#171717] text-right whitespace-nowrap">
            {formatPeso(product.selling_price)}
          </td>
          <td className="px-5 py-3.5 text-right whitespace-nowrap">
            <Badge tone={getStockBadgeTone(product)} className="font-mono">
              {stockBadgeLabel}
            </Badge>
          </td>
          {canWrite && <td className="px-5 py-3.5 text-right whitespace-nowrap">
            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
              <Button
                variant="soft"
                size="sm"
                onClick={function openStock() {
                  openStockInModal(product);
                }}
              >
                <ArrowDownToLine className="h-3.5 w-3.5 shrink-0" />
                <span>Stock In</span>
              </Button>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={Boolean(
                  actionMenu && actionMenu.product.product_id === product.product_id
                )}
                aria-label={"More actions for " + product.product_name}
                onClick={function openMenu(event) {
                  toggleActionMenu(event, product);
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E9E9E9] bg-white text-[#777777] hover:border-[#171717] hover:bg-[#EEEEED] hover:text-[#171717] transition-colors cursor-pointer"
                title="More actions"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </div>
          </td>}
        </tr>
      );
    });
    mobileCardsContent = filteredProducts.map(function renderProductCard(product) {
      let barcodeText = "No barcode";
      if (product.barcode) {
        barcodeText = product.barcode;
      }
      let stockBadgeLabel = formatQuantityWithUnit(product.current_stock, product.base_unit);
      if (getStockLevel(product) === STOCK_LEVELS.OUT) {
        stockBadgeLabel = "Out of Stock";
      }
      return (
        <div
          key={product.product_id}
          className="rounded-2xl border border-[#E9E9E9] bg-white p-4 shadow-xs space-y-3"
        >
          <div className="flex items-start gap-3">
            <ProductThumb imageUrl={product.image_url} name={product.product_name} size="lg" bg="white" noBorder={true} />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-[#171717] truncate">{product.product_name}</div>
              <div className="text-xs text-[#777777] font-mono mt-0.5">Barcode: {barcodeText}</div>
              <div className="mt-1 flex items-center gap-2">
                <Badge tone={getStockBadgeTone(product)} className="font-mono text-xs">
                  {stockBadgeLabel}
                </Badge>
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono font-bold text-[#171717]">
                {formatPeso(product.selling_price)}
              </div>
              <div className="font-mono text-tiny text-[#777777] mt-0.5">
                Cost: {formatPeso(product.cost_price)}
              </div>
            </div>
          </div>

          {canWrite && <div className="flex items-center gap-2 pt-2 border-t border-[#E9E9E9]">
            <Button
              variant="soft"
              size="sm"
              onClick={function openStock() {
                openStockInModal(product);
              }}
              className="flex-1 justify-center"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              <span>Stock In</span>
            </Button>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={Boolean(
                actionMenu && actionMenu.product.product_id === product.product_id
              )}
              aria-label={"More actions for " + product.product_name}
              onClick={function openMenu(event) {
                toggleActionMenu(event, product);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9E9E9] bg-white text-[#777777] hover:bg-[#EEEEED] hover:text-[#171717] transition-colors cursor-pointer"
              title="More actions"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          </div>}
        </div>
      );
    });
  }

  function handleExportCsv() {
    const headers = [
      { key: "product_name", label: "product_name" },
      { key: "barcode", label: "barcode" },
      { key: "category", label: "category" },
      { key: "description", label: "description" },
      { key: "image_url", label: "image_url" },
      { key: "base_unit", label: "base_unit" },
      { key: "cost_price", label: "cost_price" },
      { key: "selling_price", label: "selling_price" },
      { key: "current_stock", label: "current_stock" },
      { key: "reorder_level", label: "reorder_level" },
      { key: "allow_custom_amount", label: "allow_custom_amount" },
      { key: "is_active", label: "is_active" }
    ];

    const categoryMap = new Map();
    for (let c = 0; c < categories.length; c = c + 1) {
      categoryMap.set(categories[c].category_id, categories[c].category_name);
    }

    const rows = products.map(function (p) {
      let catName = "";
      if (p.category_id && categoryMap.has(p.category_id)) {
        catName = categoryMap.get(p.category_id);
      }
      return {
        product_name: p.product_name,
        barcode: p.barcode || "",
        category: catName,
        description: p.description || "",
        image_url: p.image_url || "",
        base_unit: p.base_unit,
        cost_price: p.cost_price,
        selling_price: p.selling_price,
        current_stock: p.current_stock,
        reorder_level: p.reorder_level,
        allow_custom_amount: Boolean(p.allow_custom_amount),
        is_active: Boolean(p.is_active)
      };
    });

    const today = getManilaIsoDateOffset(0);
    exportToCsv("products_inventory_" + today, headers, rows);
  }

  function handleExportRestockCsv() {
    const rows = buildRestockListRows(products);
    if (rows.length === 0) {
      setSuccessBanner("All active products are above their reorder levels.");
      return;
    }
    const headers = [
      { key: "product_name", label: "Product Name" },
      { key: "barcode", label: "Barcode" },
      { key: "base_unit", label: "Base Unit" },
      { key: "current_stock", label: "Current Stock" },
      { key: "reorder_level", label: "Reorder Level" },
      { key: "suggested_qty", label: "Suggested Order Qty" },
      { key: "unit_cost", label: "Unit Cost (PHP)" },
      { key: "estimated_total", label: "Estimated Cost (PHP)" }
    ];
    const today = getManilaIsoDateOffset(0);
    exportToCsv("restock_list_" + today, headers, rows);
  }

  async function handleExportXlsx() {
    try {
      const today = getManilaIsoDateOffset(0);
      await api.downloadFile("/api/products/export-xlsx", "products_inventory_" + today + ".xlsx");
    } catch (err) {
      setErrorBanner("Could not export Excel file: " + err.message);
    }
  }


  return (
    <PageLayout>
      <PageHeader title="Inventory" stackOnMobile={true}>
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <div ref={dataMenuRef} className="relative">
            <Button
              variant="secondary"
              onClick={function toggleDataMenu() {
                setDataMenuOpen(!dataMenuOpen);
              }}
              aria-haspopup="menu"
              aria-expanded={dataMenuOpen}
              title="Import or export inventory data"
            >
              <ArrowUpDown className="h-4 w-4" />
              <span>Import / Export</span>
              <ChevronDown className="h-3.5 w-3.5 ml-0.5 text-[#777777]" />
            </Button>

            {dataMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1.5 z-40 w-56 rounded-xl border border-[#E9E9E9] bg-white p-1.5 shadow-lg select-none"
              >
                {canWrite && (
                  <div>
                    <div className="px-2.5 py-1 text-3xs font-semibold uppercase tracking-wider text-[#777777]">
                      Import Data
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={function handleOpenImport() {
                        setDataMenuOpen(false);
                        setImportError("");
                        setImportFile(null);
                        setIsDraggingFile(false);
                        setImportUpdateExisting(false);
                        setImportProgress(null);
                        setImportResult(null);
                        setImportModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#EEEEED] transition-colors cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#777777]" />
                      <span>Import Products</span>
                    </button>
                    <div className="my-1 border-t border-[#E9E9E9]" />
                  </div>
                )}

                <div className="px-2.5 py-1 text-3xs font-semibold uppercase tracking-wider text-[#777777]">
                  Export Catalog
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={function handleExportXlsxClick() {
                    setDataMenuOpen(false);
                    handleExportXlsx();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#EEEEED] transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Export to Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={function handleExportCsvClick() {
                    setDataMenuOpen(false);
                    handleExportCsv();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#EEEEED] transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#777777]" />
                  <span>Export to CSV (.csv)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={function handleExportRestockClick() {
                    setDataMenuOpen(false);
                    handleExportRestockCsv();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#EEEEED] transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-amber-600" />
                  <span>Restock List (.csv)</span>
                </button>
              </div>
            )}
          </div>

          {canWrite && (
            <Button
              variant="secondary"
              onClick={function openCat() {
                setModalError("");
                setCategoryModalOpen(true);
              }}
              title="Add or manage categories"
            >
              <Plus className="h-4 w-4" />
              <span>Add Category</span>
            </Button>
          )}

          {canWrite && (
            <Button variant="primary" onClick={openCreateProduct}>
              <Plus className="h-4 w-4" />
              <span>Add Product</span>
            </Button>
          )}
        </div>
      </PageHeader>

      {successBanner && (
        <div className="mb-4 flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800">
          <span>{successBanner}</span>
          <button
            type="button"
            onClick={function () {
              setSuccessBanner("");
            }}
            className="text-emerald-600 hover:text-emerald-900 font-bold ml-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Search & Low Stock Filter Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search products or barcode..."
          className="flex-1 min-w-56 sm:min-w-64 max-w-md"
        />
        <FilterPill
          label="Low Stock"
          count={lowStockCount}
          active={lowStockOnly}
          onClick={function toggleLowStock() {
            setLowStockOnly(!lowStockOnly);
          }}
        />
      </div>

      <CategoryFilterChips
        categories={categories}
        selectedCategoryId={selectedCategoryId}
        onSelectCategory={setSelectedCategoryId}
      />

      {errorElement}

      {showInventorySkeleton && <span role="status" aria-label="Loading inventory" className="sr-only">Loading inventory</span>}

      {/* Mobile Product Card List (< md) */}
      <div className="flex-1 overflow-y-auto space-y-3 md:hidden" aria-busy={!hasLoadedInventory && !inventoryLoadFailed}>
        {mobileCardsContent}
      </div>

      {/* Desktop Product Table (>= md) */}
      <div className="hidden md:block flex-1 overflow-auto rounded-2xl border border-[#E9E9E9] bg-white" aria-busy={!hasLoadedInventory && !inventoryLoadFailed}>
        <DataTable
          stickyHead={true}
          headRow={
            <tr>
              <th className="px-5 py-3">Product</th>
              <th className="px-5 py-3 whitespace-nowrap">Unit</th>
              <th className="px-5 py-3 text-right whitespace-nowrap">Cost</th>
              <th className="px-5 py-3 text-right whitespace-nowrap">Price</th>
              <th className="px-5 py-3 text-right whitespace-nowrap">Stock</th>
              {canWrite && <th className="px-5 py-3 text-right whitespace-nowrap">Actions</th>}
            </tr>
          }
        >
          {productTableBody}
        </DataTable>
      </div>

      {/* Add / Edit Product Modal */}
      <InventoryProductModal
        open={productModalOpen}
        form={productForm}
        fieldErrors={fieldErrors}
        saving={savingProduct}
        units={units}
        categories={categories}
        errorMessage={modalError}
        imageSourceMode={imageSourceMode}
        imageFile={imageFile}
        imagePreviewUrl={imagePreviewUrl}
        existingImageUrl={existingImageUrl}
        imageUrlInput={imageUrlInput}
        imageUrlStatus={imageUrlStatus}
        imageUrlError={imageUrlError}
        onFieldChange={handleProductFieldChange}
        onFieldBlur={handleProductFieldBlur}
        onUpdateField={updateProductField}
        onImageFileSelection={handleImageFileSelection}
        onImageUrlChange={handleImageUrlChange}
        onImageSourceModeChange={setImageSourceMode}
        onFieldErrorsChange={setFieldErrors}
        onImageFileChange={setImageFile}
        onExistingImageUrlChange={setExistingImageUrl}
        onImageUrlInputChange={setImageUrlInput}
        onImageUrlStatusChange={setImageUrlStatus}
        onImageUrlErrorChange={setImageUrlError}
        onClose={function close() {
          setProductModalOpen(false);
          setFieldErrors({});
          setTouchedFields({});
        }}
        onSubmit={handleSaveProduct}
      />

            {/* Add Category Modal */}
      <InventoryCategoryModal
        open={categoryModalOpen}
        errorMessage={modalError}
        name={categoryNameInput}
        onNameChange={setCategoryNameInput}
        onClose={function close() {
          setCategoryModalOpen(false);
        }}
        onSubmit={handleCreateCategory}
      />

      {/* Selling Options Modal */}
      <InventoryOptionsModal
        product={optionsModalProduct}
        errorMessage={modalError}
        options={productOptions}
        onToggleOption={handleToggleOptionActive}
        optionName={optionName}
        onOptionNameChange={setOptionName}
        optionBarcode={optionBarcode}
        onOptionBarcodeChange={setOptionBarcode}
        optionQty={optionQty}
        onOptionQtyChange={setOptionQty}
        optionPrice={optionPrice}
        onOptionPriceChange={setOptionPrice}
        onClose={function close() {
          setOptionsModalProduct(null);
        }}
        onSubmit={handleAddOption}
      />

{/* Stock In Modal */}
      <InventoryStockInModal
        product={stockInProduct}
        saving={savingStock}
        errorMessage={modalError}
        options={stockInOptions}
        suppliers={suppliers}
        optionId={stockInOptionId}
        onOptionIdChange={setStockInOptionId}
        qty={stockInQty}
        onQtyChange={setStockInQty}
        unitCost={stockInUnitCost}
        onUnitCostChange={setStockInUnitCost}
        supplierId={stockInSupplierId}
        onSupplierIdChange={setStockInSupplierId}
        reference={stockInRef}
        onReferenceChange={setStockInRef}
        onClose={function closeStockIn() {
          setStockInProduct(null);
        }}
        onSubmit={handleStockIn}
      />

      {/* Adjust Stock Modal */}
      <InventoryAdjustModal
        product={adjustProduct}
        saving={savingStock}
        errorMessage={modalError}
        adjustType={adjustType}
        onAdjustTypeChange={setAdjustType}
        qty={adjustQty}
        onQtyChange={setAdjustQty}
        remarks={adjustRemarks}
        onRemarksChange={setAdjustRemarks}
        onClose={function closeAdjust() {
          setAdjustProduct(null);
        }}
        onSubmit={handleAdjustStock}
      />

            {/* Delete Confirmation Modal */}
      <InventoryDeleteModal
        product={deleteConfirmProduct}
        onClose={function closeDeleteConfirm() {
          setDeleteConfirmProduct(null);
        }}
        onConfirm={function confirm(product) {
          handleDeleteProduct(product);
          setDeleteConfirmProduct(null);
        }}
      />

{/* Floating More Actions Dropdown */}
      {actionMenu !== null && (
        <div
          className="fixed inset-0 z-50 select-none"
          onClick={function closeMenu() {
            setActionMenu(null);
          }}
        >
          <div
            role="menu"
            style={{ top: actionMenu.top, right: actionMenu.right }}
            className="fixed w-44 rounded-xl border border-[#E9E9E9] bg-white p-1 shadow-lg"
            onClick={function stopPropagation(event) {
              event.stopPropagation();
            }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={function handleEdit() {
                const targetProduct = actionMenu.product;
                setActionMenu(null);
                openEditProduct(targetProduct);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#171717] hover:bg-[#EEEEED] transition-colors cursor-pointer text-left"
            >
              <Pencil className="h-3.5 w-3.5 text-[#777777]" />
              <span>Edit Product</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={function handleOptions() {
                const targetProduct = actionMenu.product;
                setActionMenu(null);
                openOptionsModal(targetProduct);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#171717] hover:bg-[#EEEEED] transition-colors cursor-pointer text-left"
            >
              <Layers className="h-3.5 w-3.5 text-[#777777]" />
              <span>Selling Options</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={function handleAdjust() {
                const targetProduct = actionMenu.product;
                setActionMenu(null);
                openAdjustModal(targetProduct);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#171717] hover:bg-[#EEEEED] transition-colors cursor-pointer text-left"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#777777]" />
              <span>Adjust Stock</span>
            </button>

            <div className="my-1 border-t border-[#E9E9E9]" />

            <button
              type="button"
              role="menuitem"
              onClick={function handleDelete() {
                const targetProduct = actionMenu.product;
                setActionMenu(null);
                setDeleteConfirmProduct(targetProduct);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer text-left"
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
              <span>Remove Product</span>
            </button>
          </div>
        </div>
      )}
      <InventoryImportModal
        open={importModalOpen}
        onClose={function closeImport() {
          setImportModalOpen(false);
        }}
        onImported={async function handleImported(message) {
          setSuccessBanner(message);
          await loadAll();
        }}
      />

    </PageLayout>
  );
}
