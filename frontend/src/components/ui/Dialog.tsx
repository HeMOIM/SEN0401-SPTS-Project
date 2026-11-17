import { useRef, useState, type ReactElement, type ReactNode } from "react";
import { Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from "react-aria-components";
import { Button } from "./Button";
import { TextArea } from "./TextField";

/** Title, body and the two actions; shared by the real modal and the gallery's static drawing. */
function DialogBody({
  title,
  children,
  actions,
  staticTitle = false,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
  staticTitle?: boolean;
}) {
  return (
    <>
      {staticTitle ? (
        <h3 className="ui-dialog-title">{title}</h3>
      ) : (
        <Heading slot="title" className="ui-dialog-title">
          {title}
        </Heading>
      )}
      <div className="ui-dialog-body">{children}</div>
      <div className="ui-dialog-actions">{actions}</div>
    </>
  );
}

/** Centered confirm dialog: focus trapped, Escape and Cancel close, the confirm label says the action. */
export function ConfirmDialog({
  trigger,
  title,
  children,
  confirmLabel,
  onConfirm,
}: {
  trigger: ReactElement;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  return (
    <DialogTrigger>
      {trigger}
      <ModalOverlay className="ui-overlay" isDismissable>
        <Modal className="ui-modal">
          <Dialog className="ui-dialog" role="alertdialog">
            {({ close }) => (
              <DialogBody
                title={title}
                actions={
                  <>
                    <Button variant="secondary" onPress={close}>
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      onPress={() => {
                        onConfirm();
                        close();
                      }}
                    >
                      {confirmLabel}
                    </Button>
                  </>
                }
              >
                {children}
              </DialogBody>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  );
}

/** Dialog with one required text field (e.g. the reason for rejecting a version). */
export function FormDialog({
  trigger,
  title,
  children,
  fieldLabel,
  submitLabel,
  onSubmit,
}: {
  trigger: ReactElement;
  title: string;
  children?: ReactNode;
  fieldLabel: string;
  submitLabel: string;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  return (
    <DialogTrigger onOpenChange={(open) => open && (setText(""), setError(""))}>
      {trigger}
      <ModalOverlay className="ui-overlay" isDismissable>
        <Modal className="ui-modal">
          <Dialog className="ui-dialog">
            {({ close }) => (
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!text.trim()) {
                    setError(`Write the ${fieldLabel.toLowerCase()} first.`);
                    field.current?.focus();
                    return;
                  }
                  onSubmit(text.trim());
                  close();
                }}
              >
                <DialogBody
                  title={title}
                  actions={
                    <>
                      <Button variant="secondary" onPress={close}>
                        Cancel
                      </Button>
                      <Button variant="primary" type="submit">
                        {submitLabel}
                      </Button>
                    </>
                  }
                >
                  {children}
                  <TextArea
                    label={fieldLabel}
                    value={text}
                    onChange={(value) => {
                      setText(value);
                      setError("");
                    }}
                    error={error}
                    isRequired
                    autoFocus
                    rows={3}
                    textAreaRef={field}
                  />
                </DialogBody>
              </form>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  );
}

/** The dialog surface drawn in place (gallery screenshots); not modal, no focus trap. */
export function DialogPreview({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <div className="ui-dialog ui-dialog--preview" role="group" aria-label={`Dialog preview: ${title}`}>
      <DialogBody title={title} actions={actions} staticTitle>
        {children}
      </DialogBody>
    </div>
  );
}
