"use client"

import { useState, useEffect, type MouseEvent } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu, X, CheckCircle2, Key, Sun, Moon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { getApiConfig } from "@/lib/api"

const NAV_LINKS = [
  { label: "Contoh CV", href: "/contoh-cv-ats" },
  { label: "Template", href: "/template-cv-ats" },
  { label: "Panduan ATS", href: "/cv-ats-friendly" },
  { label: "Surat Lamaran", href: "/contoh-surat-lamaran" },
] as const

export function Navbar() {
  const pathname = usePathname()
  const [isScrolled, setIsScrolled] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [apiConfigured, setApiConfigured] = useState(false)
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    setApiConfigured(!!getApiConfig())
    setIsDark(document.documentElement.classList.contains("dark"))
    const handleScroll = () => setIsScrolled(window.scrollY > 20)
    handleScroll()
    window.addEventListener("scroll", handleScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", handleScroll)
    }
  }, [])

  useEffect(() => {
    setIsMobileMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!isMobileMenuOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileMenuOpen(false)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [isMobileMenuOpen])

  const toggleTheme = () => {
    const next = !isDark
    setIsDark(next)
    document.documentElement.classList.toggle("dark", next)
    try {
      localStorage.setItem("theme", next ? "dark" : "light")
    } catch {}
  }

  const handleHashLink = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    setIsMobileMenuOpen(false)
    if (pathname === "/") {
      const el = document.getElementById(id)
      if (el) {
        e.preventDefault()
        el.scrollIntoView({ behavior: "smooth" })
        if (id === "hero") {
          window.history.replaceState(null, "", "/")
        } else {
          window.history.replaceState(null, "", `/#${id}`)
        }
      }
    }
  }

  return (
    <header
      className={cn(
        "fixed top-0 left-0 right-0 z-50 transition-all duration-300",
        isScrolled
          ? "bg-white/80 dark:bg-background/80 backdrop-blur-xl border-b border-border shadow-sm"
          : "bg-transparent"
      )}
    >
      <div className="container flex h-16 items-center justify-between gap-4">
        <Link
          href="/"
          onClick={(e) => handleHashLink(e, "hero")}
          className="flex items-center gap-2 group shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="relative">
            <div className="absolute inset-0 bg-primary rounded-xl blur-sm opacity-60 group-hover:opacity-100 transition-opacity" />
            <div className="relative overflow-hidden rounded-xl">
              <Image
                src="/icon.png"
                alt="Logo LolosCV"
                width={36}
                height={36}
                sizes="36px"
                className="h-9 w-9"
                priority
              />
            </div>
          </div>
          <span className="text-xl font-bold text-foreground">
            Lolos<span className="text-primary">CV</span>
          </span>
        </Link>

        <nav aria-label="Navigasi utama" className="hidden lg:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "px-3.5 py-2 text-sm font-medium rounded-lg transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                )}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>

        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isDark ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
          </button>
          <Link
            href="/#api-settings"
            onClick={(e) => handleHashLink(e, "api-settings")}
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "relative")}
          >
            {apiConfigured ? (
              <CheckCircle2 className="w-4 h-4 mr-2 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Key className="w-4 h-4 mr-2" aria-hidden="true" />
            )}
            API Key
          </Link>
          <Link
            href="/#builder"
            onClick={(e) => handleHashLink(e, "builder")}
            className={cn(buttonVariants({ size: "sm" }))}
          >
            Mulai Buat CV
          </Link>
        </div>

        <button
          type="button"
          className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          aria-label={isMobileMenuOpen ? "Tutup menu" : "Buka menu"}
          aria-expanded={isMobileMenuOpen}
          aria-controls="mobile-navigation"
        >
          {isMobileMenuOpen ? (
            <X className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Menu className="w-5 h-5" aria-hidden="true" />
          )}
        </button>
      </div>

      <div
        id="mobile-navigation"
        className={cn(
          "lg:hidden border-b border-border bg-white/95 dark:bg-background/95 backdrop-blur-xl transition-all duration-300 overflow-hidden",
          isMobileMenuOpen ? "max-h-[32rem]" : "max-h-0 border-b-0"
        )}
      >
        <nav aria-label="Navigasi seluler" className="container py-4 space-y-1.5">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setIsMobileMenuOpen(false)}
                className={cn(
                  "flex min-h-[44px] w-full items-center px-4 py-2.5 text-sm font-medium rounded-lg transition-colors",
                  active
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                )}
              >
                {item.label}
              </Link>
            )
          })}
          <hr className="border-border my-2" />
          <button
            type="button"
            onClick={() => {
              toggleTheme()
              setIsMobileMenuOpen(false)
            }}
            className="flex min-h-[44px] w-full items-center px-4 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground rounded-lg hover:bg-accent transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4 mr-2.5" aria-hidden="true" /> : <Moon className="w-4 h-4 mr-2.5" aria-hidden="true" />}
            {isDark ? "Mode Terang" : "Mode Gelap"}
          </button>
          <Link
            href="/#api-settings"
            onClick={(e) => handleHashLink(e, "api-settings")}
            className={cn(buttonVariants({ variant: "ghost" }), "w-full justify-start min-h-[44px]")}
          >
            {apiConfigured ? (
              <CheckCircle2 className="w-4 h-4 mr-2.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Key className="w-4 h-4 mr-2.5" aria-hidden="true" />
            )}
            {apiConfigured ? "Ubah API Key" : "Konfigurasi API Key"}
          </Link>
          <Link
            href="/#builder"
            onClick={(e) => handleHashLink(e, "builder")}
            className={cn(buttonVariants(), "w-full min-h-[44px]")}
          >
            Mulai Buat CV
          </Link>
        </nav>
      </div>
    </header>
  )
}
