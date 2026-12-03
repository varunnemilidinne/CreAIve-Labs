-- Allow anyone (even not logged in) to submit a lead from the website
create policy "Anyone can insert a lead"
  on leads for insert
  with check (true);
