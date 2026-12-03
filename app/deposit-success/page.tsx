export default function DepositSuccess() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-6">
      <div className="text-center max-w-sm">
        <div className="text-6xl mb-4 text-[#c47a2b]"></div>
        <h1 className="text-white text-2xl font-extrabold mb-2">Deposit received!</h1>
        <p className="text-zinc-400 text-sm leading-relaxed">
          Your $35 deposit is confirmed. Your pup's grooming appointment is locked in.
          We'll see you soon!
        </p>
      </div>
    </div>
  )
}
