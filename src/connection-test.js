import { supabase } from "./supabase.js";

async function testConnection() {
  const { data, error } = await supabase.from("connection_test").select("*");

  if (error) {
    console.error("Supabase query failed:", error);
    return;
  }

  console.log("Database connection successful:", data);
}

testConnection();
