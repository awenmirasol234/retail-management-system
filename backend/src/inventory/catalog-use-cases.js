import { createCategoryEntity, createSupplierEntity } from "./domain.js";

export async function listCategories(dependencies) {
  return dependencies.categoryRepository.listAll();
}

export async function createCategory(dependencies, input) {
  const safeInput = input || {};
  const category = createCategoryEntity(
    Object.assign({}, safeInput, { category_id: dependencies.idGenerator.nextId() })
  );
  await dependencies.categoryRepository.save(category);
  return category;
}

export async function listSuppliers(dependencies) {
  return dependencies.supplierRepository.listAll();
}

export async function createSupplier(dependencies, input) {
  const safeInput = input || {};
  const supplier = createSupplierEntity(
    Object.assign({}, safeInput, { supplier_id: dependencies.idGenerator.nextId() })
  );
  await dependencies.supplierRepository.save(supplier);
  return supplier;
}

export async function listUnits(dependencies) {
  return dependencies.unitRepository.listAll();
}
