"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type FeedbackRow = {
  id: string;
  user_id: string | null;
  email: string | null;
  category: string;
  message: string;
  app_version: string | null;
  platform: string | null;
  created_at: string;
};

const CATEGORIES = ["all", "general", "bug", "suggestion", "other"] as const;

export default function AdminFeedbackPage() {
  const [items, setItems] = useState<FeedbackRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("all");

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      let q = supabase
        .from("feedback")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (category !== "all") q = q.eq("category", category);
      const { data } = await q;
      setItems((data as FeedbackRow[]) || []);
      setLoading(false);
    }
    load();
  }, [category]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Feedback</h1>
        <p className="text-sm text-muted mt-1">
          In-app feedback submissions, newest first.
        </p>
      </div>

      <Tabs
        value={category}
        onValueChange={(v) => setCategory(v as typeof category)}
      >
        <TabsList>
          {CATEGORIES.map((c) => (
            <TabsTrigger key={c} value={c} className="capitalize">
              {c}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle className="capitalize">{category} feedback</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted py-6 text-center">Loading…</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">
              No feedback yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((f) => (
                <li key={f.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="secondary" className="capitalize">
                      {f.category}
                    </Badge>
                    {f.platform && (
                      <span className="text-xs text-muted">{f.platform}</span>
                    )}
                    {f.app_version && (
                      <span className="text-xs text-muted">
                        v{f.app_version}
                      </span>
                    )}
                    <span className="text-xs text-muted ml-auto">
                      {new Date(f.created_at).toLocaleString("en-SG")}
                    </span>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{f.message}</p>
                  {(f.email || f.user_id) && (
                    <div className="text-xs text-muted mt-2">
                      {f.email || (
                        <span className="font-mono">
                          {f.user_id?.slice(0, 8)}…
                        </span>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
