import {authenticated} from "@/lib/auth";
import {redirect} from "next/navigation";
import type { Metadata } from "next";
import { PeopleScreen } from "./people-screen";
export const metadata: Metadata = { title: "사람 관리" };
export default async function PeoplePage() { if(!await authenticated())redirect("/login"); return <PeopleScreen />; }
