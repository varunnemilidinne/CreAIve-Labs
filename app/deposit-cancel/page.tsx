export default function DepositCancel() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-6">
      <div className="text-center max-w-sm">
        <div className="text-6xl mb-4 text-[#c47a2b]">:(</div>
        <h1 className="text-white text-2xl font-extrabold mb-2">No problem!</h1>
        <p className="text-zinc-400 text-sm leading-relaxed">
          Your appointment is still confirmed. We'll collect payment when you come in.
          See you at the salon!
        </p>
      </div>
    </div>
  )
}
