import {authenticated} from "@/lib/auth";
import {redirect} from "next/navigation";
import type { Metadata } from "next";
import { RestaurantsScreen } from "./restaurants-screen";
export const metadata: Metadata = { title: "식당 관리" };
export default async function RestaurantsPage() { if(!await authenticated())redirect("/login"); return <RestaurantsScreen/>; }
