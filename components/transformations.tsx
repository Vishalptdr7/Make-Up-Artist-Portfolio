"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import type { GalleryPage } from "@/lib/catalog/gallery";
import { mediaUrl } from "@/lib/catalog/media";
import { EditorialTitle, type SectionCopy } from "./site-presentation";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import "./transformations.css";

type Client = GalleryPage["items"][number];

function ClientCard({client,remaining,onExpand}: {client:Client;remaining:number;onExpand:()=>void}) {
  const [selected,setSelected] = useState<number|null>(null);
  const photos = [client.before,...client.after];
  const label = (i:number) => i ? "After " + (photos.length>2 ? i : "") : "Before";
  const opener = useRef<HTMLButtonElement|null>(null);
  return <article className="transformation-card">
    <div className="client-mosaic" data-count={photos.length}>
      {photos.map((photo,i)=><button key={i} type="button"
        aria-label={"Enlarge " + client.title + " " + label(i)}
        onClick={event=>{opener.current=event.currentTarget;setSelected(i);}}>
        <Image src={mediaUrl(photo,720)} alt="" fill sizes="(max-width:650px) 49vw, (max-width:1000px) 24vw, 16vw"/>
        <span>{label(i)}</span>
      </button>)}
      {remaining>0 && <button type="button" className="client-more" onClick={onExpand}
        aria-label={"Show "+remaining+" more clients"}>+{remaining.toLocaleString("en-IN")} more</button>}
    </div>
    <h3>{client.title}</h3>
    {client.caption && <p>{client.caption}</p>}
    <Dialog open={selected!==null} onOpenChange={open=>{if(!open)setSelected(null);}}>
      {selected!==null && <DialogContent className="client-viewer" closeLabel="Close photos"
        onCloseAutoFocus={event=>{event.preventDefault();opener.current?.focus();}}>
        <DialogTitle>{client.title}</DialogTitle>
        <DialogDescription aria-live="polite">{selected ? "After makeup · View " + selected : "Before makeup"}</DialogDescription>
        <div className="client-large">
          <Image src={mediaUrl(photos[selected],1600)} alt={client.title+" "+label(selected)} fill sizes="(max-width:800px) 90vw, 760px"/>
        </div>
        <div className="client-controls">
          {photos.map((_,i)=><button type="button" key={i} aria-pressed={i===selected} onClick={()=>setSelected(i)}>{label(i)}</button>)}
        </div>
      </DialogContent>}
    </Dialog>
  </article>;
}

export function Transformations({initial,copy}:{initial:GalleryPage;copy:SectionCopy}) {
  const [page,setPage] = useState(initial);
  const [expanded,setExpanded] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const heading=useRef<HTMLHeadingElement>(null);
  const clients=expanded ? page.items : page.items.slice(0,3);
  function expandGallery() {
    setExpanded(true);
    requestAnimationFrame(() => {
      heading.current?.focus({preventScroll:true});
      heading.current?.scrollIntoView({block:"start"});
    });
  }
  if (!page.total) return null;
  async function go(number:number) {
    setBusy(true);
    setError("");
    try {
      const response=await fetch("/api/transformations?page="+number,{cache:"no-store"});
      if(!response.ok) throw new Error();
      const next:GalleryPage=await response.json();
      if (!next.items.length && number>1) throw new Error();
      setPage(next);
      requestAnimationFrame(()=>heading.current?.focus());
    } catch {
      setError("Could not load these clients. Please try again.");
    } finally { setBusy(false); }
  }
  const start=(page.page-1)*page.size;
  return <section id="transformations" className="client-gallery frame" aria-labelledby="client-title">
    <div className="section-heading">
      <div>
        {copy.eyebrow && <span className="eyebrow dark-kicker"><i />{copy.eyebrow}</span>}
        <h2 id="client-title" tabIndex={-1} ref={heading} aria-label={!copy.title && !copy.accent ? "Client transformations" : undefined}><EditorialTitle copy={copy}/></h2>
        {copy.intro && <p>{copy.intro}</p>}
      </div>
      <p aria-live="polite">{start+1}–{start+clients.length} of {page.total.toLocaleString("en-IN")} {page.total===1?"client":"clients"}</p>
    </div>
    <div className="client-grid" data-preview={!expanded} aria-busy={busy}>
      {clients.map((client,index)=><ClientCard key={client.id} client={client}
        remaining={!expanded && index===2 ? page.total-3 : 0} onExpand={expandGallery}/>)}
    </div>
    {!expanded && page.total > 1 && (
      <div className="client-controls client-browse">
        <button type="button" onClick={expandGallery}>View all {page.total.toLocaleString("en-IN")} clients</button>
      </div>
    )}
    {expanded && <div className="client-controls">
        {page.total>page.size && <>
          <button disabled={busy||page.page===1} onClick={()=>go(page.page-1)}>Previous</button>
          <span>{page.page} / {Math.ceil(page.total/page.size)}</span>
          <button disabled={busy||start+clients.length>=page.total} onClick={()=>go(page.page+1)}>Next</button>
        </>}
        <button disabled={busy} onClick={()=>{setPage(initial);setExpanded(false);setError("");heading.current?.focus();}}>Show fewer</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
