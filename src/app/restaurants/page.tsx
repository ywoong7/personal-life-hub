import type { Metadata } from "next";
import { RestaurantsScreen } from "./restaurants-screen";
export const metadata: Metadata = { title: "식당 관리" };
export default function RestaurantsPage() { return <RestaurantsScreen/>; }
