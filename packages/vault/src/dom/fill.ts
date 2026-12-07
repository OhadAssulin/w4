// Filling a field the way a person typing would look to the page: the value
// set through the element's own setter (so frameworks that wrap `value`, like
// React, see a change), then "input" and "change" events.
import { isVisible, type LoginForm } from "./fields";

export function setFieldValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (setter) setter.call(input, value);
  else input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Fills a login into a form: the username (if the form has one), and the
 * password into a sign-in form's password field or a sign-up form's new
 * password fields. Fields that aren't showing are left alone (forms hidden to
 * harvest autofilled passwords get nothing). Returns what was filled.
 */
export function fillForm(form: LoginForm, login: { username?: string; password?: string }): { username: boolean; password: boolean } {
  const done = { username: false, password: false };
  if (login.username !== undefined && form.username && isVisible(form.username)) {
    setFieldValue(form.username, login.username);
    done.username = true;
  }
  if (login.password !== undefined) {
    const targets = form.kind === "signup" ? form.fresh : form.current ? [form.current] : [];
    for (const field of targets.filter(isVisible)) {
      setFieldValue(field, login.password);
      done.password = true;
    }
  }
  return done;
}
