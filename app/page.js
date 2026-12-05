import Link from "next/link";
import MovieExplorer from "@/app/components/MovieExplorer";

export default function HomePage() {
  return (
    <>
      <section className="hero-section">
        <div className="hero-copy"><p className="eyebrow">THE NIGHT IS YOURS</p><h1>Big stories.<br /><span>Better seats.</span></h1><p>Find a movie, pick the perfect seat and keep your ticket ready for the show.</p><div className="hero-actions"><Link className="button" href="/movies">Explore movies</Link><Link className="button button-outline" href="/cinemas">Find a cinema</Link></div><div className="hero-note"><span className="hero-dot" />Find a seat in a few simple steps</div></div>
        <div className="hero-art"><div className="hero-photo-card"><img src="/images/cinema-audience.png" alt="Moviegoers enjoying a film in a cinema" /></div></div>
      </section>
      <div className="page-wrap"><MovieExplorer /></div>
      <section className="how-section"><div className="page-wrap"><p className="eyebrow">A SIMPLE NIGHT OUT</p><h2>From first look to first scene</h2><div className="step-grid"><article><span>01</span><h3>Find the film</h3><p>Browse what is playing and see what is coming soon.</p></article><article><span>02</span><h3>Choose your seats</h3><p>Check the live seat map and hold your picks while you check out.</p></article><article><span>03</span><h3>Show your ticket</h3><p>Keep your booking reference and ticket ready for entry.</p></article></div></div></section>
    </>
  );
}
