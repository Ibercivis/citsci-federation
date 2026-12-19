/**
 * The labels the existing-accounts part reads on an application's own
 * sign-in form. Needs neither the Broker nor a browser.
 */

import { describe, expect, it } from "vitest";
import { signInLabels } from "./e2e/existing-accounts.ts";

const account = {
  email: "ana@example.invalid",
  password: "a-password",
  shownAs: "ana@example.invalid",
};

describe("the labels of an application's own sign-in form", () => {
  it("are the English ones when the descriptor gives none", () => {
    const { email, password } = signInLabels(account);
    expect(email).toBe("Email");
    expect(password).toBeInstanceOf(RegExp);
    expect("Password *").toMatch(password);
    expect("Confirm password").not.toMatch(password);
  });

  it("are the descriptor's, for a site that does not show English", () => {
    expect(
      signInLabels({
        ...account,
        emailLabel: "Correo electrónico",
        passwordLabel: "Ingresa tu contraseña",
      }),
    ).toEqual({
      email: "Correo electrónico",
      password: "Ingresa tu contraseña",
    });
  });

  it("keep the English password label when only the address label is given", () => {
    const { email, password } = signInLabels({
      ...account,
      emailLabel: "E-mail",
    });
    expect(email).toBe("E-mail");
    expect("Password").toMatch(password);
  });
});
