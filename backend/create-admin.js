import fs from "node:fs";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { openSqliteDatabase } from "./src/db/sqlite.js";
import { createAuthCrypto } from "./src/auth/crypto.js";
import { createSqliteUserRepository } from "./src/auth/sqlite-repo.js";
import { createCreateUserUseCase } from "./src/auth/user-use-cases.js";
import { createDefaultIdGenerator, createSystemClock } from "./src/shared/ports.js";

function readHiddenInput(promptText, input, output) {
  return new Promise(function readInput(resolve, reject) {
    if (!input.isTTY || typeof input.setRawMode !== "function") {
      reject(
        new Error("Run this command with an interactive terminal, such as docker compose exec -it.")
      );
      return;
    }

    let value = "";
    output.write(promptText);

    function finish(error) {
      input.off("data", handleInput);
      input.setRawMode(false);
      input.pause();
      output.write("\n");
      if (error) {
        reject(error);
        return;
      }
      resolve(value);
    }

    function handleInput(inputText) {
      for (const character of inputText) {
        if (character === "\u0003" || character === "\u0004") {
          finish(new Error("Cancelled"));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish(null);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = Array.from(value).slice(0, -1).join("");
          continue;
        }
        value = value + character;
      }
    }

    input.setEncoding("utf8");
    input.setRawMode(true);
    input.resume();
    input.on("data", handleInput);
  });
}

async function main() {
  const databasePath = process.env.DATABASE_PATH;
  if (!databasePath || databasePath === ":memory:" || !fs.existsSync(databasePath)) {
    throw new Error("DATABASE_PATH must point to an existing disk-based database");
  }

  const prompts = readline.createInterface({ input: stdin, output: stdout });
  let database = null;
  try {
    const username = await prompts.question("Username: ");
    const fullName = await prompts.question("Full name: ");
    prompts.close();

    const pin = await readHiddenInput("PIN (4–8 characters): ", stdin, stdout);
    const pinConfirmation = await readHiddenInput("Confirm PIN: ", stdin, stdout);
    if (pin !== pinConfirmation) {
      throw new Error("PINs do not match");
    }

    database = openSqliteDatabase(databasePath);
    const createUser = createCreateUserUseCase({
      userRepository: createSqliteUserRepository(database),
      authCrypto: createAuthCrypto(),
      idGenerator: createDefaultIdGenerator(),
      clock: createSystemClock()
    });
    const user = await createUser({
      username: username,
      full_name: fullName,
      role: "OWNER",
      pin: pin
    });

    stdout.write("Created OWNER account for " + user.username + ". Sign in through the app.\n");
  } finally {
    prompts.close();
    if (database) {
      database.close();
    }
  }
}

main().catch(function reportError(error) {
  stdout.write("Could not create OWNER account: " + error.message + "\n");
  process.exitCode = 1;
});
