import type { Metadata } from "next";
import { PeopleScreen } from "./people-screen";
export const metadata: Metadata = { title: "사람 관리" };
export default function PeoplePage() { return <PeopleScreen />; }
