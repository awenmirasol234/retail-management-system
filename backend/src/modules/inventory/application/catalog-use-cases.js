import { createCategoryEntity, createSupplierEntity } from "../domain/domain.js";

export function createListCategoriesUseCase(dependencies) {
  return async function execute() {
    return dependencies.categoryRepository.listAll();
  };
}

export function createCreateCategoryUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const category = createCategoryEntity(
      Object.assign({}, safeInput, { category_id: dependencies.idGenerator.nextId() })
    );
    await dependencies.categoryRepository.save(category);
    return category;
  };
}

export function createListSuppliersUseCase(dependencies) {
  return async function execute() {
    return dependencies.supplierRepository.listAll();
  };
}

export function createCreateSupplierUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const supplier = createSupplierEntity(
      Object.assign({}, safeInput, { supplier_id: dependencies.idGenerator.nextId() })
    );
    await dependencies.supplierRepository.save(supplier);
    return supplier;
  };
}

export function createListUnitsUseCase(dependencies) {
  return async function execute() {
    return dependencies.unitRepository.listAll();
  };
}
