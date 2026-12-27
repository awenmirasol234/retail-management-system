import { ConflictError, NotFoundError, UnauthorizedError } from "../shared/errors.js";
import { sanitizeUser, validatePin } from "./domain.js";
import { runInUnitOfWork } from "../shared/ports.js";
import { generateSalt, hashPin, verifyPin } from "./crypto.js";
import {
  buildNewUserRecord,
  ensureActiveOwnerRemains,
  requireInput,
  resolveUpdatedUserFields,
  validateNewUserFields,
  validateUserId
} from "./user-helpers.js";

export async function createUser(dependencies, input) {
  requireInput(input);

  const fields = validateNewUserFields(input, true);
  const userRepository = dependencies.userRepository;

  const existing = await userRepository.findByUsername(fields.username);
  if (existing) {
    throw new ConflictError("Username already exists");
  }

  const user = buildNewUserRecord(dependencies, {
    username: fields.username,
    full_name: fields.full_name,
    role: fields.role,
    pin: fields.pin
  });

  await userRepository.createUser(user);
  return sanitizeUser(user);
}

export async function updateUser(dependencies, userId, input) {
  const userRepository = dependencies.userRepository;
  const sessionRepository = dependencies.sessionRepository;
  const clock = dependencies.clock;

  return runInUnitOfWork(dependencies.unitOfWork, async function updateUserInTransaction() {
    validateUserId(userId);
    requireInput(input);

    const user = await userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError("User not found");
    }

    const updatedFields = resolveUpdatedUserFields(user, input);
    await ensureActiveOwnerRemains(user, updatedFields, userRepository);
    let revokeSessions = false;
    if (!updatedFields.is_active) {
      revokeSessions = true;
    }
    if (updatedFields.pin_hash !== user.pin_hash) {
      revokeSessions = true;
    }
    if (updatedFields.role !== user.role) {
      revokeSessions = true;
    }
    if (revokeSessions) {
      await sessionRepository.deleteByUserId(userId);
    }

    const nowIso = clock.nowIso();
    const updated = await userRepository.updateUser(userId, {
      full_name: updatedFields.full_name,
      role: updatedFields.role,
      pin_hash: updatedFields.pin_hash,
      pin_salt: updatedFields.pin_salt,
      is_active: updatedFields.is_active,
      updated_at: nowIso
    });

    return sanitizeUser(updated);
  });
}

export async function listUsers(dependencies) {
  const users = await dependencies.userRepository.listUsers();
  return users.map(sanitizeUser);
}

export async function changePin(dependencies, input) {
  requireInput(input);

  const userId = input.user_id;
  validateUserId(userId);

  const currentPin = validatePin(input.current_pin);
  const newPin = validatePin(input.new_pin);

  const userRepository = dependencies.userRepository;
  const user = await userRepository.findById(userId);
  if (!user) {
    throw new NotFoundError("User not found");
  }

  if (!verifyPin(currentPin, user.pin_salt, user.pin_hash)) {
    throw new UnauthorizedError("Current PIN is incorrect");
  }

  const newSalt = generateSalt();
  const newHash = hashPin(newPin, newSalt);
  const nowIso = dependencies.clock.nowIso();

  await userRepository.updateUser(userId, {
    full_name: user.full_name,
    role: user.role,
    pin_hash: newHash,
    pin_salt: newSalt,
    is_active: user.is_active,
    updated_at: nowIso
  });

  if (dependencies.sessionRepository) {
    await dependencies.sessionRepository.deleteByUserId(userId);
  }

  return { success: true };
}
