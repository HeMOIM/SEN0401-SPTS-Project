/**
 * /_ui — development-only control gallery: every control of src/components/ui in every state, for
 * screenshots and review. main.tsx mounts it only when import.meta.env.DEV, so production builds
 * do not contain it. `?scheme=dark` draws the dark scheme.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import "../styles/gallery.css";
import { Button } from "../components/ui/Button";
import { TextArea, TextField } from "../components/ui/TextField";
import { OptionList, Select } from "../components/ui/Select";
import { CalendarView, DatePicker } from "../components/ui/DatePicker";
import { Checkbox, RadioList, SegmentedChoice } from "../components/ui/Choice";
import { Tab, TabList, TabPanel, Tabs } from "../components/ui/Tabs";
import { FileDrop } from "../components/ui/DropZone";
import { ConfirmDialog, DialogPreview, FormDialog } from "../components/ui/Dialog";
import { ToastRegion, useToast } from "../components/ui/Toast";
import {
  Disclosure,
  ProgressLine,
  TextBar,
  Tooltip,
  TooltipPreview,
  TwoSegmentProgress,
} from "../components/ui/Overlay";
import { ClauseDiff, ProofMark } from "../components/ui/Marks";
import { Strip, TrailSkeleton } from "../components/trail/Trail";
import { Check, Chevron, Close, ExternalArrow } from "../components/ui/icons";
import { docLength, type TrailClause } from "../lib/trail";

function ChevronGlyphs() {
  return (
    <span className="gal-glyphs" aria-hidden="true">
      <Chevron />
      <Chevron direction="right" />
      <Check />
      <Close />
      <ExternalArrow size={16} />
    </span>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="gal-section" aria-labelledby={`gal-${id}`}>
      <h2 className="gal-title" id={`gal-${id}`}>
        {title}
      </h2>
      <div className="gal-grid">{children}</div>
    </section>
  );
}

function Specimen({ state, children, wide }: { state: string; children: ReactNode; wide?: boolean }) {
  return (
    <figure className={wide ? "gal-spec gal-spec--wide" : "gal-spec"}>
      <div className="gal-spec-body">{children}</div>
      <figcaption className="gal-state">{state}</figcaption>
    </figure>
  );
}

const SINCE_OPTIONS = [
  { id: "any", label: "Any time" },
  { id: "v5", label: "Since 2 Feb 2026 (v5)" },
  { id: "v3", label: "Since 9 Nov 2025 (v3)" },
  { id: "v1", label: "Since 3 Jan 2025 (v1)" },
  { id: "date", label: "A date…" },
];

/** A 214-clause strip with the 14 changes of the chatterbox v7 example. */
function sampleClauses(count: number, changed: number[]): TrailClause[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `v7-c${i + 1}`,
    length: 60 + ((i * 97) % 260),
    changed: changed.includes(i),
  }));
}

export default function Gallery() {
  const [params] = useSearchParams();
  const scheme = params.get("scheme") === "dark" ? "dark" : "light";
  useEffect(() => {
    document.title = "Controls | ClauseTrail";
    const root = document.documentElement;
    const before = root.style.colorScheme;
    root.style.colorScheme = scheme;
    return () => {
      root.style.colorScheme = before;
    };
  }, [scheme]);

  const notify = useToast();
  const [question, setQuestion] = useState("What changed about my location data?");
  const [since, setSince] = useState("v5");
  const [date, setDate] = useState("2026-02-02");
  const [emptyDate, setEmptyDate] = useState("");
  const [source, setSource] = useState("tracked");
  const [reason, setReason] = useState("text");
  const [checked, setChecked] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const chosen = useMemo(
    () => new File(["x".repeat(18_840)], "whatsapp-terms-2026-11-17.txt", { type: "text/plain" }),
    [],
  );
  const [chosenFile, setChosenFile] = useState<File | null>(chosen);
  const strip = useMemo(() => sampleClauses(214, [3, 9, 40, 41, 42, 120, 160]), []);
  const stripOld = useMemo(() => sampleClauses(205, [12, 150]), []);

  return (
    <div className="frame gal">
      <header className="gal-head">
        <h1 className="svc-title">Controls</h1>
        <p className="gal-lede">
          Every control of the ClauseTrail interface in every state ({scheme} scheme). Development build only.
        </p>
      </header>

      <Section id="buttons" title="Buttons">
        {(["primary", "secondary", "quiet"] as const).map((variant) => (
          <div className="gal-row" key={variant}>
            <Specimen state={`${variant}: default`}>
              <Button variant={variant}>
                {variant === "primary"
                  ? "Ask"
                  : variant === "secondary"
                    ? "Verify this version"
                    : "Show report"}
              </Button>
            </Specimen>
            <Specimen state="hover">
              <Button variant={variant} className="is-hover">
                {variant === "primary"
                  ? "Ask"
                  : variant === "secondary"
                    ? "Verify this version"
                    : "Show report"}
              </Button>
            </Specimen>
            <Specimen state="focus-visible">
              <Button variant={variant} className="is-focus">
                {variant === "primary"
                  ? "Ask"
                  : variant === "secondary"
                    ? "Verify this version"
                    : "Show report"}
              </Button>
            </Specimen>
            <Specimen state="pressed">
              <Button variant={variant} className="is-pressed is-hover">
                {variant === "primary"
                  ? "Ask"
                  : variant === "secondary"
                    ? "Verify this version"
                    : "Show report"}
              </Button>
            </Specimen>
            <Specimen state="disabled, with reason">
              <div className="gal-stack">
                <Button variant={variant} disabledReason="Publish needs every clause decided: 3 are pending.">
                  {variant === "primary"
                    ? "Publish version 2"
                    : variant === "secondary"
                      ? "Retry anchor"
                      : "Show report"}
                </Button>
              </div>
            </Specimen>
            <Specimen state="loading">
              <Button
                variant={variant}
                isLoading
                loadingLabel={variant === "primary" ? "Asking…" : "Verifying…"}
              >
                {variant === "primary" ? "Ask" : "Verify this version"}
              </Button>
            </Specimen>
          </div>
        ))}
      </Section>

      <Section id="fields" title="Text fields">
        <Specimen state="empty, placeholder">
          <TextField label="Ask about WhatsApp" placeholder="What changed about my location data…" />
        </Specimen>
        <Specimen state="filled">
          <TextField label="Ask about WhatsApp" value={question} onChange={setQuestion} />
        </Specimen>
        <Specimen state="focus-visible">
          <TextField label="Operator token" defaultValue="ct_••••••••" inputClassName="is-focus" />
        </Specimen>
        <Specimen state="hint">
          <TextField
            label="Source URL"
            defaultValue="https://telegram.org/tos"
            hint="Must be on the app’s own domain."
          />
        </Specimen>
        <Specimen state="error">
          <TextField label="Ask about WhatsApp" value="" error="Type a question first." />
        </Specimen>
        <Specimen state="read-only (asking)">
          <TextField label="Ask about WhatsApp" value="What changed about my location data?" isReadOnly />
        </Specimen>
        <Specimen state="disabled, with reason">
          <TextField
            label="Ask about X"
            placeholder="What changed about my location data…"
            isDisabled
            hint="Nothing to ask about yet: no version of X’s policies has been captured."
          />
        </Specimen>
        <Specimen state="text area">
          <TextArea label="Reason for rejecting" placeholder="What is wrong with this version…" rows={3} />
        </Specimen>
        <Specimen state="text area, error">
          <TextArea
            label="Reason for rejecting"
            value=""
            error="Write the reason for rejecting first."
            rows={3}
          />
        </Specimen>
      </Section>

      <Section id="select" title="Select">
        <Specimen state="placeholder">
          <Select
            label="App"
            options={[
              { id: "whatsapp", label: "WhatsApp" },
              { id: "telegram", label: "Telegram" },
            ]}
            value={null}
            onChange={() => undefined}
            placeholder="Choose an app"
          />
        </Specimen>
        <Specimen state="with value">
          <Select label="Since" options={SINCE_OPTIONS} value={since} onChange={setSince} />
        </Specimen>
        <Specimen state="hover">
          <Select
            label="Since"
            options={SINCE_OPTIONS}
            value="any"
            onChange={() => undefined}
            triggerClassName="is-hover"
          />
        </Specimen>
        <Specimen state="focus-visible">
          <Select
            label="Since"
            options={SINCE_OPTIONS}
            value="any"
            onChange={() => undefined}
            triggerClassName="is-focus"
          />
        </Specimen>
        <Specimen state="disabled, with reason">
          <Select
            label="Since"
            options={SINCE_OPTIONS}
            value="any"
            onChange={() => undefined}
            isDisabled
            hint="“Since” needs two published versions of this document."
          />
        </Specimen>
        <Specimen state="open: focused option (band), selected option (shade + check)" wide>
          <div className="gal-open">
            <Select
              label="Since"
              options={SINCE_OPTIONS}
              value="v5"
              onChange={() => undefined}
              triggerClassName="is-open"
            />
            <div className="ui-popover gal-popover">
              <OptionList
                options={SINCE_OPTIONS}
                focusedId="v3"
                selectedKeys={["v5"]}
                aria-label="Since options"
              />
            </div>
          </div>
        </Specimen>
      </Section>

      <Section id="date" title="Date field and calendar">
        <Specimen state="empty">
          <DatePicker label="Since date" value={emptyDate} onChange={setEmptyDate} />
        </Specimen>
        <Specimen state="filled">
          <DatePicker label="Since date" value={date} onChange={setDate} />
        </Specimen>
        <Specimen state="focus-visible">
          <DatePicker
            label="Since date"
            value="2026-02-02"
            onChange={() => undefined}
            groupClassName="is-focus"
          />
        </Specimen>
        <Specimen state="disabled">
          <DatePicker label="Since date" value="2026-02-02" onChange={() => undefined} isDisabled />
        </Specimen>
        <Specimen state="error">
          <DatePicker
            label="Since date"
            value="2027-01-04"
            onChange={() => undefined}
            error="Choose a date on or before today."
          />
        </Specimen>
        <Specimen state="calendar popover: today underlined, selected day filled" wide>
          <div className="ui-popover gal-popover gal-popover--calendar">
            <div className="ui-calendar-dialog">
              <CalendarView standalone value="2026-11-03" label="Since date, November 2026" />
            </div>
          </div>
        </Specimen>
      </Section>

      <Section id="checkbox" title="Checkbox">
        <Specimen state="unchecked">
          <Checkbox>Only versions in review</Checkbox>
        </Specimen>
        <Specimen state="checked">
          <Checkbox isSelected={checked} onChange={setChecked}>
            Show removed clauses
          </Checkbox>
        </Specimen>
        <Specimen state="indeterminate">
          <Checkbox isIndeterminate>All concepts (2 of 5)</Checkbox>
        </Specimen>
        <Specimen state="hover">
          <Checkbox className="is-hover">Only versions in review</Checkbox>
        </Specimen>
        <Specimen state="focus-visible">
          <Checkbox className="is-focus" defaultSelected>
            Show removed clauses
          </Checkbox>
        </Specimen>
        <Specimen state="disabled">
          <Checkbox isDisabled defaultSelected>
            Approximate location
          </Checkbox>
        </Specimen>
      </Section>

      <Section id="choice" title="Segmented choice and radio list">
        <Specimen state="selected first" wide>
          <SegmentedChoice
            label="Source"
            value={source}
            onChange={setSource}
            options={[
              { id: "tracked", label: "Tracked copy" },
              { id: "upload", label: "Upload a file" },
            ]}
          />
        </Specimen>
        <Specimen state="hover second, focus-visible first" wide>
          <SegmentedChoice
            label="Source"
            value="tracked"
            onChange={() => undefined}
            options={[
              { id: "tracked", label: "Tracked copy", className: "is-focus" },
              { id: "upload", label: "Upload a file", className: "is-hover" },
            ]}
          />
        </Specimen>
        <Specimen state="one option disabled" wide>
          <SegmentedChoice
            label="Source"
            value="upload"
            onChange={() => undefined}
            options={[
              { id: "tracked", label: "Tracked copy", isDisabled: true },
              { id: "upload", label: "Upload a file" },
            ]}
            hint="The tracked copy is only kept for published versions."
          />
        </Specimen>
        <Specimen state="radio list" wide>
          <RadioList
            label="Reject reason"
            value={reason}
            onChange={setReason}
            options={[
              { id: "text", label: "The captured text is not the policy" },
              { id: "clauses", label: "Clauses are split wrongly", className: "is-hover" },
              { id: "other", label: "Another reason (write it below)", isDisabled: true },
            ]}
          />
        </Specimen>
      </Section>

      <Section id="tabs" title="Tabs">
        <Specimen state="first selected, second hover" wide>
          <Tabs defaultSelectedKey="terms">
            <TabList aria-label="WhatsApp documents">
              <Tab id="terms">Terms of service</Tab>
              <Tab id="privacy" className="is-hover">
                Privacy policy
              </Tab>
            </TabList>
            <TabPanel id="terms" className="gal-tabpanel">
              Terms of service: 1 published version.
            </TabPanel>
            <TabPanel id="privacy" className="gal-tabpanel">
              Privacy policy: 1 captured version, not published yet.
            </TabPanel>
          </Tabs>
        </Specimen>
        <Specimen state="focus-visible, one disabled" wide>
          <Tabs defaultSelectedKey="privacy" disabledKeys={["cookies"]}>
            <TabList aria-label="Telegram documents">
              <Tab id="terms">Terms of service</Tab>
              <Tab id="privacy" className="is-focus">
                Privacy policy
              </Tab>
              <Tab id="cookies">Cookie policy</Tab>
            </TabList>
            <TabPanel id="terms" className="gal-tabpanel">
              Terms of service.
            </TabPanel>
            <TabPanel id="privacy" className="gal-tabpanel">
              Privacy policy.
            </TabPanel>
            <TabPanel id="cookies" className="gal-tabpanel">
              Cookie policy.
            </TabPanel>
          </Tabs>
        </Specimen>
      </Section>

      <Section id="drop" title="File drop">
        <Specimen state="empty" wide>
          <FileDrop label="Policy file" file={file} onFile={setFile} />
        </Specimen>
        <Specimen state="dragging a file over" wide>
          <FileDrop label="Policy file" file={null} onFile={() => undefined} zoneClassName="is-drop" />
        </Specimen>
        <Specimen state="focus-visible" wide>
          <FileDrop label="Policy file" file={null} onFile={() => undefined} zoneClassName="is-focus" />
        </Specimen>
        <Specimen state="file chosen" wide>
          <FileDrop label="Policy file" file={chosenFile} onFile={setChosenFile} />
        </Specimen>
        <Specimen state="wrong type" wide>
          <FileDrop
            label="Policy file"
            file={null}
            onFile={() => undefined}
            forcedError="“terms.pdf” is not a .txt or .html file. Choose a .txt or .html file."
          />
        </Specimen>
      </Section>

      <Section id="dialog" title="Dialogs">
        <Specimen state="confirm (drawn in place)" wide>
          <DialogPreview
            title="Stop tracking Snapchat?"
            actions={
              <>
                <Button variant="secondary">Cancel</Button>
                <Button variant="primary">Stop tracking</Button>
              </>
            }
          >
            <p>Its published versions stay public. No new captures are taken until you add it again.</p>
          </DialogPreview>
        </Specimen>
        <Specimen state="form (drawn in place)" wide>
          <DialogPreview
            title="Reject Telegram version 2"
            actions={
              <>
                <Button variant="secondary">Cancel</Button>
                <Button variant="primary">Reject version</Button>
              </>
            }
          >
            <TextArea
              label="Reason for rejecting"
              value=""
              error="Write the reason for rejecting first."
              rows={2}
            />
          </DialogPreview>
        </Specimen>
        <Specimen state="live: opens the modal (focus trapped, Escape closes)" wide>
          <div className="gal-inline">
            <ConfirmDialog
              trigger={<Button variant="secondary">Stop tracking Snapchat</Button>}
              title="Stop tracking Snapchat?"
              confirmLabel="Stop tracking"
              onConfirm={() => notify("Stopped tracking Snapchat")}
            >
              <p>Its published versions stay public. No new captures are taken until you add it again.</p>
            </ConfirmDialog>
            <FormDialog
              trigger={<Button variant="secondary">Reject version</Button>}
              title="Reject Telegram version 2"
              fieldLabel="Reason for rejecting"
              submitLabel="Reject version"
              onSubmit={() => notify("Rejected Telegram version 2")}
            />
          </div>
        </Specimen>
      </Section>

      <Section id="feedback" title="Toast, tooltip, disclosure">
        <Specimen state="toast (drawn in place)" wide>
          <ToastRegion
            preview
            toasts={[{ id: 1, message: "Published Telegram version 2" }]}
            onDismiss={() => undefined}
          />
        </Specimen>
        <Specimen state="live toast, bottom-left, 4 s">
          <Button variant="secondary" onPress={() => notify("Queued a new capture of WhatsApp")}>
            Re-crawl WhatsApp
          </Button>
        </Specimen>
        <Specimen state="tooltip (hover or focus, 400 ms)">
          <div className="gal-stack">
            <Tooltip content="0x7d1f3c0a9b2e44f1c6a8d05e3b9f71c2a4e6d8b0f13579bdf2468ace0ca1d2e3">
              <Button variant="quiet">0x7d1f…d2e3</Button>
            </Tooltip>
            <TooltipPreview>0x7d1f3c0a9b2e…a1d2e3</TooltipPreview>
          </div>
        </Specimen>
        <Specimen state="disclosure closed">
          <Disclosure title="Show report">
            <p className="gal-small">SHACL: 2 clauses have no concept.</p>
          </Disclosure>
        </Specimen>
        <Specimen state="disclosure open">
          <Disclosure title="Hide report" defaultExpanded>
            <p className="gal-small">SHACL: 2 clauses have no concept.</p>
          </Disclosure>
        </Specimen>
        <Specimen state="disclosure focus-visible">
          <Disclosure title="Show report" triggerClassName="is-focus">
            <p className="gal-small">SHACL: 2 clauses have no concept.</p>
          </Disclosure>
        </Specimen>
      </Section>

      <Section id="progress" title="Progress and loading">
        <Specimen state="progress line (asking); hidden under reduced motion" wide>
          <div className="gal-stack">
            <ProgressLine label="Reading 2 published versions" />
            <p className="gal-small">Reading 2 published versions…</p>
          </div>
        </Specimen>
        <Specimen state="two segments: decided / pending">
          <TwoSegmentProgress decided={12} total={15} label="Telegram version 2 review" />
        </Specimen>
        <Specimen state="two segments: all decided">
          <TwoSegmentProgress decided={15} total={15} label="Telegram version 2 review" />
        </Specimen>
        <Specimen state="skeleton: trail rows" wide>
          <TrailSkeleton rows={2} />
        </Specimen>
        <Specimen state="skeleton: text bars">
          <div className="gal-stack-tight">
            <TextBar className="ui-textbar--title" width="200px" />
            <TextBar width="90%" />
            <TextBar width="64%" />
          </div>
        </Specimen>
      </Section>

      <Section id="marks" title="Marks">
        <Specimen state="proof states">
          <div className="gal-stack-tight">
            <ProofMark state="anchored" />
            <ProofMark state="pending" />
            <ProofMark state="none" />
            <ProofMark state="mismatch" />
          </div>
        </Specimen>
        <Specimen state="word marks: added and removed">
          <p className="chg-text">
            <ClauseDiff
              before="We share your city-level location with advertising partners."
              after="We share your approximate location with advertising partners."
            />
          </p>
        </Specimen>
        <Specimen state="trail strips: 214 and 205 clauses on one character scale" wide>
          <div className="gal-strips">
            <Strip clauses={strip} longestChars={docLength(strip)} />
            <Strip clauses={stripOld} longestChars={docLength(strip)} rowIndex={1} />
          </div>
        </Specimen>
        <Specimen state="drawn glyphs: chevron, check, close, external arrow">
          <ChevronGlyphs />
        </Specimen>
      </Section>
    </div>
  );
}
