export class ActionFormData {
  constructor() { throw new Error('Cannot present a form while compiling UI'); }
}

export class ModalFormData {
  constructor() { throw new Error('Cannot present a form while compiling UI'); }
}

export const uiManager = {
  closeAllForms(): never { throw new Error('Cannot close forms while compiling UI'); },
};
