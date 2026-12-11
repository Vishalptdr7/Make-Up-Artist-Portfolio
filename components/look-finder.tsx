"use client";

import { useEffect, useRef, useState } from "react";
import type { BeautyBookingOption } from "@/lib/catalog/beauty-booking";
import type { Package } from "@/lib/catalog/types";

const skinOptions = ["Dry", "Oily", "Combination", "Balanced", "I'm not sure"] as const;
const finishes = ["Natural satin", "Soft matte", "Luminous"] as const;
const occasions = ["Party or celebration", "My engagement", "My wedding"] as const;
const lengths = ["Above the chin", "Chin to shoulder", "Below the shoulder"] as const;
const hairstyles = ["Wear it down", "Half up", "Off my neck"] as const;
type Skin = typeof skinOptions[number];

const makeupBase: Record<Skin, string> = {
  Dry: "Try a creamy base in thin layers. Keep powder light over areas that feel dry.",
  Oily: "Try a lightweight base and set the areas that get shiny first. Add more coverage only where you want it.",
  Combination: "Ask for a satin base on the cheeks and a light dusting of powder through the T-zone.",
  Balanced: "Try a sheer, even base and build coverage where you want a more polished finish.",
  "I'm not sure": "Start with a light base. Ask the artist to show you a small swatch in daylight before choosing the coverage.",
};
const finishDetail = {
  "Natural satin": "Keep some of your natural skin texture visible and finish with a softly blended blush.",
  "Soft matte": "Ask for a velvet finish through the centre of the face and a softly diffused blush.",
  Luminous: "Place a soft sheen high on the cheeks so you can choose exactly where the light catches.",
};
const facial: Record<Skin, string> = {
  Dry: "Ask about a hydrating facial with a creamy mask if you like a soft, dewy finish.",
  Oily: "Ask about a light cleansing facial with a rinse-off mask and a lightweight finish.",
  Combination: "Ask about a customised facial with a lighter finish on the T-zone and a richer mask on the cheeks.",
  Balanced: "A classic facial with cleansing, massage and a finishing mask is one option if you enjoy pre-event pampering.",
  "I'm not sure": "You can skip a facial. If you would like one, describe how your skin feels after cleansing so the artist can help you choose.",
};
const hairIdeas = {
  "Above the chin": {
    "Wear it down": "Try a side part with one side tucked back. A small decorative pin gives short hair a focal point.",
    "Half up": "Pin a small front section back on one side for a half-up effect that works with shorter layers.",
    "Off my neck": "Sweep the sides back with slim pins for an updo effect without needing enough length for a bun.",
  },
  "Chin to shoulder": {
    "Wear it down": "Try a softly waved bob, or define your natural texture and tuck one side behind your ear.",
    "Half up": "Try two small side twists pinned together at the crown, leaving the ends loose.",
    "Off my neck": "Try a low pinned twist. The artist can tuck shorter layers at the nape individually.",
  },
  "Below the shoulder": {
    "Wear it down": "Try a side sweep with loose waves, or wear your natural curls defined over one shoulder.",
    "Half up": "Try a half-up crown twist. Leave the lengths loose to show their texture from the back.",
    "Off my neck": "Try a low chignon with a soft side part. Keeping the lengths at the nape leaves a detailed neckline visible.",
  },
};

function Choice<T extends string>({ label, options, value, onChoose }: {
  label: string; options: readonly T[]; value: T | ""; onChoose: (value: T) => void;
}) {
  return <label className="bs-field">{label}
    <select required value={value} onChange={event => {
      const selected = options.find(option => option === event.target.value);
      if (selected) onChoose(selected);
    }}>
      <option value="" disabled>Choose an option</option>
      {options.map(option => <option key={option}>{option}</option>)}
    </select>
  </label>;
}

export type LookFinderProps = {
  beautyOptions: BeautyBookingOption[];
  packages: Package[];
  onEstimate: (id: string) => void;
};

export function LookFinder({ beautyOptions, packages, onEstimate }: LookFinderProps) {
  const [skin, setSkin] = useState<Skin | "">("");
  const [sensitive, setSensitive] = useState(false);
  const [finish, setFinish] = useState<typeof finishes[number]>("Natural satin");
  const [occasion, setOccasion] = useState<typeof occasions[number]>("Party or celebration");
  const [length, setLength] = useState<typeof lengths[number] | "">("");
  const [style, setStyle] = useState<typeof hairstyles[number]>("Wear it down");
  const [showResult, setShowResult] = useState(false);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (showResult) resultHeading.current?.focus();
  }, [showResult]);

  if (!showResult || !skin || !length) return (
    <form className="look-finder" ref={form} onSubmit={event => { event.preventDefault(); setShowResult(true); }}>
      <p>Tell us about your skin, your hair and the finish you love.</p>
      <Choice label="How does your skin usually feel?" options={skinOptions} value={skin} onChoose={setSkin} />
      <label className="look-finder-check"><input type="checkbox" checked={sensitive}
        onChange={e => setSensitive(e.target.checked)} /> My skin is sensitive or reacts to new products</label>
      <Choice label="Preferred makeup finish" options={finishes} value={finish} onChoose={setFinish} />
      <Choice label="What's the occasion?" options={occasions} value={occasion} onChoose={setOccasion} />
      <Choice label="Hair length" options={lengths} value={length} onChoose={setLength} />
      <Choice label="How would you like to wear your hair?" options={hairstyles} value={style} onChoose={setStyle} />
      <button type="submit" className="bs-btn">See my suggestions</button>
    </form>
  );

  const occasionName = {
    "My wedding": /\bbridal\b|\bwedding\b/i,
    "My engagement": /\bengagement\b/i,
    "Party or celebration": /\bparty\b|\boccasion\b/i,
  }[occasion];
  const occasionPackages = packages.filter(item => item.category === (occasion === "My wedding" ? "bridal" : "party"));
  const makeupService = beautyOptions.find(item => item.menuKey === "makeup" && occasionName.test(item.name))
    ?? occasionPackages.find(item => occasionName.test(item.name))
    ?? occasionPackages[0];
  // Link to a general facial consultation or menu item, never infer suitability from a specialised treatment name.
  const generalFacial = beautyOptions.find(item => item.menuKey === "skin" &&
    /^(?:classic |customised |customized )?facials?(?:\s*\(all types\))?$/i.test(item.name.trim()));
  const hairStyling = beautyOptions.find(item => item.menuKey === "hair" &&
    /^(?:(?:occasion|event|party)\s+)?hair\s*styl(?:e|es|ing)$/i.test(item.name.trim()));
  const cards = [
    { title: "Makeup", copy: makeupBase[skin] + " " + finishDetail[finish] +
        (sensitive ? " Tell the artist which complexion products you already wear comfortably." : ""), service: makeupService },
    { title: "Hairstyle", copy: hairIdeas[length][style], service: hairStyling },
    { title: "Facial", copy: sensitive
        ? "A facial is optional. Tell the artist which products you already tolerate before choosing a service. For an upcoming event, you can keep your usual preparation."
        : facial[skin], service: !sensitive && skin !== "I'm not sure" ? generalFacial : undefined },
  ];
  return <div className="look-finder">
    <h4 tabIndex={-1} ref={resultHeading}>Your look suggestions</h4>
    {cards.map(({ title, copy, service }) => <section className="studio-chat-answer" key={title} aria-label={title}>
      <strong>{title}</strong><p>{copy}</p>
      {service && <button type="button" className="look-finder-service" onClick={() => onEstimate(service.id)}>
        Estimate {service.name}
      </button>}
    </section>)}
    <button type="button" className="bs-btn secondary" onClick={() => {
      setShowResult(false);
      requestAnimationFrame(() => form.current?.querySelector("select")?.focus());
    }}>Edit my answers</button>
  </div>;
}
