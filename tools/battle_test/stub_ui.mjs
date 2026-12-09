// A stand-in for @minecraft/server-ui (tools/battle_test): forms are built and never shown. An action form's show is
// recorded in shown (its title, the player and its buttons' text and icons), so a test can tell which screen opened for
// whom; an answer pushed onto answers is what the next action form shown resolves to (else it never answers).
import { anything } from "./stub_server.mjs";

export const shown = [], answers = [];
export class ActionFormData {
    constructor() { this._title = ""; this._buttons = []; }
    title(t) { this._title = t; return this; }
    body() { return this; }
    button(text, icon) { this._buttons.push({ text, icon }); return this; }
    header() { return this; }
    label() { return this; }
    divider() { return this; }
    show(player) { shown.push({ title: this._title, player, buttons: this._buttons }); return answers.length ? Promise.resolve(answers.shift()) : new Promise(() => { }); }
}
export const MessageFormData = anything(), ModalFormData = anything();
export const FormCancelationReason = anything(), uiManager = anything();
