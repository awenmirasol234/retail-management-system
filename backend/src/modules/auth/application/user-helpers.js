import { ConflictError, ValidationError } from "../../../shared/domain/errors.js";
import {
  ROLES,
  validateFullName,
  validatePin,
  validateRole,
  validateUsername
} from "../domain/domain.js";
import { normalizeBoolean } from "../../../shared/domain/validation.js";

export function requireInput(input) {
  if (!input) {
    throw new ValidationError("Input is required");
  }
}

function buildUserCredentials(authCrypto, pin) {
  const salt = authCrypto.generateSalt();
  return {
    pin_hash: authCrypto.hashPin(pin, salt),
    pin_salt: salt
  };
}

export function buildNewUserRecord(dependencies, fields) {
  const credentials = buildUserCredentials(dependencies.authCrypto, fields.pin);
  const nowIso = dependencies.clock.nowIso();

  return {
    user_id: dependencies.idGenerator.nextId(),
    username: fields.username,
    full_name: fields.full_name,
    role: fields.role,
    pin_hash: credentials.pin_hash,
    pin_salt: credentials.pin_salt,
    is_active: 1,
    created_at: nowIso,
    updated_at: nowIso
  };
}

export function validateNewUserFields(input, roleRequired) {
  const fields = {
    username: validateUsername(input.username),
    full_name: validateFullName(input.full_name),
    pin: validatePin(input.pin)
  };
  if (roleRequired) {
    fields.role = validateRole(input.role);
  }
  return fields;
}

export function validateUserId(userId) {
  if (!userId || typeof userId !== "string") {
    throw new ValidationError("User ID is required");
  }
}

export function resolveUpdatedUserFields(user, input, dependencies) {
  let fullName = user.full_name;
  if (input.full_name !== undefined) {
    fullName = validateFullName(input.full_name);
  }

  let role = user.role;
  if (input.role !== undefined) {
    role = validateRole(input.role);
  }

  let isActive = user.is_active;
  if (input.is_active !== undefined) {
    isActive = normalizeBoolean(input.is_active, user.is_active, "is_active");
  }

  const credentials = resolveUpdatedCredentials(user, input, dependencies.authCrypto);
  return {
    full_name: fullName,
    role: role,
    pin_hash: credentials.pin_hash,
    pin_salt: credentials.pin_salt,
    is_active: isActive
  };
}

function resolveUpdatedCredentials(user, input, authCrypto) {
  if (input.pin === undefined || input.pin === "") {
    return {
      pin_hash: user.pin_hash,
      pin_salt: user.pin_salt
    };
  }

  const validPin = validatePin(input.pin);
  return buildUserCredentials(authCrypto, validPin);
}

export async function ensureActiveOwnerRemains(user, updatedFields, userRepository) {
  const removingActiveOwner =
    user.role === ROLES.OWNER &&
    user.is_active &&
    (updatedFields.role !== ROLES.OWNER || !updatedFields.is_active);

  if (removingActiveOwner && userRepository.countActiveOwners) {
    const activeOwnerCount = await userRepository.countActiveOwners();
    if (activeOwnerCount <= 1) {
      throw new ConflictError("At least one active owner account is required");
    }
  }
}
