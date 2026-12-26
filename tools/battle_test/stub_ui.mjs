// A stand-in for @minecraft/server-ui (tools/battle_test): forms are built and never shown. An action form's show is
// recorded in shown (its title, its body, the player, its buttons' text and icons, and its labels, headers and dividers in
// order), so a test can tell which screen opened for whom; an answer pushed onto answers is what the next action form
// shown resolves to (else it never answers).
import { anything } from "./stub_server.mjs";

export const shown = [], answers = [];
export class ActionFormData {
    constructor() { this._title = ""; this._buttons = []; this._elements = []; }
    title(t) { this._title = t; return this; }
    body(t) { this._body = t; return this; }
    button(text, icon) { this._buttons.push({ text, icon }); return this; }
    header(text) { this._elements.push({ kind: "header", text }); return this; }
    label(text) { this._elements.push({ kind: "label", text }); return this; }
    divider() { this._elements.push({ kind: "divider" }); return this; }
    show(player) { shown.push({ title: this._title, body: this._body, player, buttons: this._buttons, elements: this._elements }); return answers.length ? Promise.resolve(answers.shift()) : new Promise(() => { }); }
}
export const MessageFormData = anything(), ModalFormData = anything();
export const FormCancelationReason = { UserBusy: "UserBusy", UserClosed: "UserClosed" }, uiManager = anything();
