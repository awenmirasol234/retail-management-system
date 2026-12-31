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
import {
  adjustStock,
  createCategory,
  createProduct,
  createSellingOption,
  deleteProduct,
  downloadFile,
  listAllProducts,
  listCategories,
  listSellingOptions,
  listSuppliers,
  listUnits,
  saveProductImageUrl,
  stockIn,
  updateProduct,
  updateSellingOption,
  uploadProductImage
} from "../api.js";
import { exportToCsv } from "../export.js";
import { DEFAULT_CAPABILITIES, getPageDescription } from "../navigation.js";
import {
  formatPeso,
  formatQuantityWithUnit,
  getManilaIsoDateOffset
} from "../format.js";
import {
  buildRestockListRows,
  COMMON_BASE_UNITS,
  createEmptyProductForm,
  filterProducts,
  getStockBadgeTone,
  getStockLevel,
  sortInventoryProducts,
  STOCK_LEVELS,
  validateImageUrl,
  validateProductFormField,
  validateProductImageFile
} from "../products.js";
import { Badge } from "../components/Badge.jsx";
import { Button } from "../components/Button.jsx";
import { CategoryFilterChips } from "../components/CategoryFilterChips.jsx";
import { DataTable, SortableHeader } from "../components/DataTable.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { FilterPill } from "../components/FilterPill.jsx";

import { Modal } from "../components/Modal.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PageLayout } from "../components/PageLayout.jsx";
import { Pagination, paginateItems } from "../components/Pagination.jsx";
import { ProductThumb } from "../components/ProductThumb.jsx";
import { SearchInput } from "../components/SearchInput.jsx";
import { Select } from "../components/Select.jsx";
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
  const [stockStatusFilter, setStockStatusFilter] = useState("ALL");
  const [sortKey, setSortKey] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [currentPage, setCurrentPage] = useState(1);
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
  const [savingCategory, setSavingCategory] = useState(false);
  const [savingOption, setSavingOption] = useState(false);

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
        categoriesPromise = listCategories();
        suppliersPromise = listSuppliers();
      }
      const results = await Promise.all([
        listAllProducts({
          pageSize: PRODUCT_PAGE_SIZE,
          shouldContinue: function isLoadCurrent() {
            if (!isMounted.current) {
              return false;
            }
            return currentLoad === loadVersion.current;
          }
        }),
        categoriesPromise,
        suppliersPromise,
        listUnits().catch(function handleUnitsError() {
          return null;
        })
      ]);
      if (!isMounted.current || currentLoad !== loadVersion.current) {
        return;
      }
      if (results[0] === null) {
        return;
      }
      setProducts(results[0]);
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
          await updateProduct(productId, payload);
          savedProductForm.current = productForm;
        } else {
          payload.current_stock = Number(productForm.current_stock);
          const savedProduct = await createProduct(payload);
          productId = savedProduct.product_id;
          const savedForm = Object.assign({}, productForm, { product_id: productId });
          savedProductForm.current = savedForm;
          setProductForm(savedForm);
        }
      }

      if (imageSourceMode === "url" && imageUrlInput.trim().length > 0) {
        try {
          await saveProductImageUrl(productId, imageUrlInput.trim());
        } catch (error) {
          setModalError("Product saved, but image download failed: " + error.message);
          await loadAll();
          return;
        }
      } else if (imageSourceMode === "file" && imageFile) {
        try {
          await uploadProductImage(productId, imageFile);
        } catch (error) {
          setModalError("Product saved. Image upload failed: " + error.message);
          await loadAll();
          return;
        }
      } else if (productForm.product_id && !existingImageUrl && !imageFile && !imageUrlInput.trim()) {
        try {
          await updateProduct(productId, { image_url: null });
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
      await deleteProduct(product.product_id);
      await loadAll();
    } catch (error) {
      setErrorBanner(error.message);
    }
  }

  async function handleCreateCategory(event) {
    event.preventDefault();
    if (savingCategory) {
      return;
    }
    setModalError("");
    const categoryName = categoryNameInput.trim();
    if (categoryName.length === 0) {
      setModalError("Category name is required");
      return;
    }
    setSavingCategory(true);
    try {
      await createCategory({ category_name: categoryName });
      setCategoryNameInput("");
      setCategoryModalOpen(false);
      await loadAll();
    } catch (error) {
      setModalError(error.message);
    } finally {
      setSavingCategory(false);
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
      const list = await listSellingOptions(product.product_id);
      setProductOptions(list);
      setOptionsModalProduct(product);
    } catch (error) {
      setErrorBanner(error.message);
    }
  }

  async function handleAddOption(event) {
    event.preventDefault();
    if (!optionsModalProduct || savingOption) {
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
    setSavingOption(true);
    try {
      let barcode = null;
      if (optionBarcode.trim().length > 0) {
        barcode = optionBarcode.trim();
      }
      await createSellingOption(optionsModalProduct.product_id, {
        option_name: optionNameValue,
        barcode: barcode,
        quantity: optionQuantity,
        price: optionPriceValue
      });
      const updatedList = await listSellingOptions(optionsModalProduct.product_id);
      setProductOptions(updatedList);
      setOptionName("");
      setOptionBarcode("");
      setOptionQty("");
      setOptionPrice("");
    } catch (error) {
      setModalError(error.message);
    } finally {
      setSavingOption(false);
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
      const list = await listSellingOptions(product.product_id);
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
      await stockIn(payload);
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

      await adjustStock({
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
      await updateSellingOption(optionsModalProduct.product_id, option.option_id, {
        is_active: !option.is_active
      });
      const updatedList = await listSellingOptions(optionsModalProduct.product_id);
      setProductOptions(updatedList);
    } catch (error) {
      setModalError(error.message);
    }
  }

  function handleSort(columnKey) {
    if (sortKey === columnKey) {
      if (sortDirection === "asc") {
        setSortDirection("desc");
      } else {
        setSortDirection("asc");
      }
    } else {
      setSortKey(columnKey);
      setSortDirection("asc");
    }
    setCurrentPage(1);
  }

  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let inactiveCount = 0;
  const stockFilteredProducts = [];

  for (let index = 0; index < products.length; index++) {
    const product = products[index];
    const isInactive = product.is_active === false || product.is_active === 0;
    const stockLevel = getStockLevel(product);
    if (isInactive) {
      inactiveCount = inactiveCount + 1;
    } else if (stockLevel === STOCK_LEVELS.OUT) {
      outOfStockCount = outOfStockCount + 1;
    } else if (stockLevel === STOCK_LEVELS.LOW) {
      lowStockCount = lowStockCount + 1;
    } else {
      inStockCount = inStockCount + 1;
    }

    if (stockStatusFilter === "IN_STOCK" && (isInactive || stockLevel !== STOCK_LEVELS.HEALTHY)) {
      continue;
    }
    if (stockStatusFilter === "LOW" && (isInactive || stockLevel !== STOCK_LEVELS.LOW)) {
      continue;
    }
    if (stockStatusFilter === "OUT" && (isInactive || stockLevel !== STOCK_LEVELS.OUT)) {
      continue;
    }
    if (stockStatusFilter === "INACTIVE" && !isInactive) {
      continue;
    }
    if (selectedCategoryId !== "ALL" && product.category_id !== selectedCategoryId) {
      continue;
    }
    stockFilteredProducts.push(product);
  }

  const filteredProducts = filterProducts(stockFilteredProducts, searchQuery);
  const sortedProducts = sortInventoryProducts(filteredProducts, sortKey, sortDirection);
  const paginatedProducts = paginateItems(sortedProducts, currentPage, 25);
  const visibleProducts = paginatedProducts.items;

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
  } else if (sortedProducts.length === 0) {
    const hasSearch = searchQuery.trim().length > 0;
    const hasCategory = selectedCategoryId !== "ALL";
    const hasStatusFilter = stockStatusFilter !== "ALL";

    if (stockStatusFilter === "LOW" && !hasSearch && !hasCategory) {
      emptyProductsMessage = "No products currently meet the low-stock criteria.";
    } else if (stockStatusFilter === "OUT" && !hasSearch && !hasCategory) {
      emptyProductsMessage = "No products are currently out of stock.";
    } else if (stockStatusFilter === "INACTIVE" && !hasSearch && !hasCategory) {
      emptyProductsMessage = "No inactive products found.";
    } else if (hasSearch && !hasStatusFilter && !hasCategory) {
      emptyProductsMessage = 'No products matching "' + searchQuery.trim() + '".';
    } else if (hasCategory && !hasStatusFilter && !hasSearch) {
      emptyProductsMessage = "No products in this category.";
    } else {
      emptyProductsMessage = "No products match the current filters.";
    }

    let clearLabel = "Clear Filters";
    if (hasSearch && !hasStatusFilter && !hasCategory) {
      clearLabel = "Clear Search";
    }
    emptyProductsAction = {
      label: clearLabel,
      variant: "secondary",
      onClick: function clearInventoryFilters() {
        setSearchQuery("");
        setSelectedCategoryId("ALL");
        setStockStatusFilter("ALL");
        setCurrentPage(1);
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
  } else if (visibleProducts.length > 0) {
    productTableBody = visibleProducts.map(function renderRow(product) {
      let barcodeText = "No barcode";
      if (product.barcode) {
        barcodeText = product.barcode;
      }
      const stockLevel = getStockLevel(product);
      const isInactive = product.is_active === false || product.is_active === 0;
      let stockBadgeLabel = formatQuantityWithUnit(product.current_stock, product.base_unit);
      if (stockLevel === STOCK_LEVELS.OUT) {
        stockBadgeLabel = "Out of Stock";
      } else if (stockLevel === STOCK_LEVELS.LOW) {
        stockBadgeLabel = "Low: " + stockBadgeLabel;
      }

      let metaParts = [barcodeText];
      if (product.category_name) {
        metaParts.unshift(product.category_name);
      }
      let inactiveTag = null;
      if (isInactive) {
        inactiveTag = (
          <Badge tone="neutral" className="ml-2 px-1.5 py-0.5 text-3xs">
            Inactive
          </Badge>
        );
      }

      return (
        <tr key={product.product_id} className="hover:bg-[#EEEEED]/50 transition-colors">
          <td className="px-5 py-3.5">
            <div className="flex items-center gap-3.5">
              <ProductThumb imageUrl={product.image_url} name={product.product_name} size="md" bg="white" noBorder={true} />
              <div className="min-w-0">
                <div className="flex items-center truncate text-sm font-semibold text-[#171717]">
                  <span className="truncate">{product.product_name}</span>
                  {inactiveTag}
                </div>
                <div className="mt-0.5 font-mono text-xs text-[#777777]">{metaParts.join(" · ")}</div>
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
              <Button
                variant="secondary"
                size="sm"
                onClick={function openEdit() {
                  openEditProduct(product);
                }}
                ariaLabel={"Edit " + product.product_name}
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" />
                <span>Edit</span>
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
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E9E9E9] bg-white text-[#777777] hover:border-[#171717] hover:bg-[#EEEEED] hover:text-[#171717] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#171717] transition-colors cursor-pointer"
                title="More actions"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </div>
          </td>}
        </tr>
      );
    });
    mobileCardsContent = visibleProducts.map(function renderProductCard(product) {
      let barcodeText = "No barcode";
      if (product.barcode) {
        barcodeText = product.barcode;
      }
      const stockLevel = getStockLevel(product);
      const isInactive = product.is_active === false || product.is_active === 0;
      let stockBadgeLabel = formatQuantityWithUnit(product.current_stock, product.base_unit);
      if (stockLevel === STOCK_LEVELS.OUT) {
        stockBadgeLabel = "Out of Stock";
      } else if (stockLevel === STOCK_LEVELS.LOW) {
        stockBadgeLabel = "Low: " + stockBadgeLabel;
      }
      let mobileMeta = "Barcode: " + barcodeText;
      if (product.category_name) {
        mobileMeta = product.category_name + " · " + mobileMeta;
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
              <div className="text-xs text-[#777777] font-mono mt-0.5">
                {mobileMeta}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Badge tone={getStockBadgeTone(product)} className="font-mono text-xs">
                  {stockBadgeLabel}
                </Badge>
                {isInactive && (
                  <Badge tone="neutral" className="text-xs">
                    Inactive
                  </Badge>
                )}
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
            <Button
              variant="secondary"
              size="sm"
              onClick={function openEdit() {
                openEditProduct(product);
              }}
              className="flex-1 justify-center"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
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
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9E9E9] bg-white text-[#777777] hover:bg-[#EEEEED] hover:text-[#171717] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#171717] transition-colors cursor-pointer"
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
      await downloadFile("/api/products/export-xlsx", "products_inventory_" + today + ".xlsx");
    } catch (err) {
      setErrorBanner("Could not export Excel file: " + err.message);
    }
  }


  return (
    <PageLayout>
      <PageHeader title="Inventory" subtitle={getPageDescription("inventory")} stackOnMobile={true}>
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

          {canWrite && capabilities.catalog_extras && (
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

      {/* Search, Stock Status & Sort Toolbar */}
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <SearchInput
            value={searchQuery}
            onChange={function onSearchChange(val) {
              setSearchQuery(val);
              setCurrentPage(1);
            }}
            placeholder="Search products or barcode..."
            className="flex-1 min-w-56 sm:min-w-64 max-w-md"
          />
          <Select
            size="sm"
            ariaLabel="Sort products"
            value={sortKey + ":" + sortDirection}
            onChange={function onSortChange(event) {
              const parts = event.target.value.split(":");
              setSortKey(parts[0]);
              setSortDirection(parts[1]);
              setCurrentPage(1);
            }}
            className="w-44"
          >
            <option value="name:asc">Name (A–Z)</option>
            <option value="name:desc">Name (Z–A)</option>
            <option value="stock:asc">Stock (Low to High)</option>
            <option value="stock:desc">Stock (High to Low)</option>
            <option value="price:asc">Price (Low to High)</option>
            <option value="price:desc">Price (High to Low)</option>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <FilterPill
            label="All"
            count={products.length}
            active={stockStatusFilter === "ALL"}
            onClick={function () {
              setStockStatusFilter("ALL");
              setCurrentPage(1);
            }}
          />
          <FilterPill
            label="In Stock"
            count={inStockCount}
            active={stockStatusFilter === "IN_STOCK"}
            onClick={function () {
              setStockStatusFilter("IN_STOCK");
              setCurrentPage(1);
            }}
          />
          <FilterPill
            label="Low Stock"
            count={lowStockCount}
            active={stockStatusFilter === "LOW"}
            onClick={function () {
              setStockStatusFilter("LOW");
              setCurrentPage(1);
            }}
          />
          <FilterPill
            label="Out of Stock"
            count={outOfStockCount}
            active={stockStatusFilter === "OUT"}
            onClick={function () {
              setStockStatusFilter("OUT");
              setCurrentPage(1);
            }}
          />
          {inactiveCount > 0 && (
            <FilterPill
              label="Inactive"
              count={inactiveCount}
              active={stockStatusFilter === "INACTIVE"}
              onClick={function () {
                setStockStatusFilter("INACTIVE");
                setCurrentPage(1);
              }}
            />
          )}
        </div>
      </div>

      <CategoryFilterChips
        categories={categories}
        selectedCategoryId={selectedCategoryId}
        onSelectCategory={function onCatSelect(catId) {
          setSelectedCategoryId(catId);
          setCurrentPage(1);
        }}
      />

      {errorElement}

      {showInventorySkeleton && <span role="status" aria-label="Loading inventory" className="sr-only">Loading inventory</span>}

      {/* Mobile Product Card List (< md) */}
      <div className="flex-1 overflow-y-auto space-y-3 md:hidden" aria-busy={!hasLoadedInventory && !inventoryLoadFailed}>
        {mobileCardsContent}
        <Pagination
          totalItems={sortedProducts.length}
          pageSize={25}
          currentPage={paginatedProducts.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="products"
        />
      </div>

      {/* Desktop Product Table (>= md) */}
      <div className="hidden md:flex md:flex-col flex-1 overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white" aria-busy={!hasLoadedInventory && !inventoryLoadFailed}>
        <div className="flex-1 overflow-auto">
          <DataTable
            stickyHead={true}
            headRow={
              <tr>
                <SortableHeader
                  label="Product"
                  sortKey="name"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                />
                <th className="px-5 py-3 whitespace-nowrap">Unit</th>
                <SortableHeader
                  label="Cost"
                  sortKey="cost"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                  align="right"
                />
                <SortableHeader
                  label="Price"
                  sortKey="price"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                  align="right"
                />
                <SortableHeader
                  label="Stock"
                  sortKey="stock"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                  align="right"
                />
                {canWrite && <th className="px-5 py-3 text-right whitespace-nowrap">Actions</th>}
              </tr>
            }
          >
            {productTableBody}
          </DataTable>
        </div>
        <Pagination
          totalItems={sortedProducts.length}
          pageSize={25}
          currentPage={paginatedProducts.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="products"
        />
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
        saving={savingCategory}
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
        saving={savingOption}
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
