import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { Button } from './ui/button';
import { PasswordPopup } from './passwordPopup';
import { cn } from '@/lib/utils';
import sendEmail from '@/app/api/sendEmail';
import { useUser } from '@clerk/nextjs';

interface EmailProps {
    open: boolean;
    setOpen: React.Dispatch<React.SetStateAction<boolean>>;
    content: string;
    password: string;
    setPassword: React.Dispatch<React.SetStateAction<string>>;
    setContent: React.Dispatch<React.SetStateAction<string>>;
    setMessages: React.Dispatch<React.SetStateAction<{ by: string; content: string }[]>>;
    prompt: string;
    initialSubject?: string;
    initialTo?: string;
}

const EmailPopup = ({
    open, setOpen, content, password, setPassword, setContent, setMessages, prompt, initialSubject, initialTo
}: EmailProps) => {
    const [passOpen, setPassOpen] = useState<boolean>(false)
    const [to, setTo] = useState<string>("")
    const [sub, setSub] = useState<string>("")
    const [red, setRed] = useState<boolean>(false)
    const [loading, setLoading] = useState<boolean>(false);

    useEffect(() => {
        if (open) {
            if (initialSubject && !sub) setSub(initialSubject);
            if (initialTo && !to) {
                const match = initialTo.match(/[^\s@]+@[^\s@]+\.[^\s@]+/);
                if (match) setTo(match[0]);
            }
        }
    }, [open, initialSubject, initialTo, sub, to]);

    useEffect(() => {
        if (red) {
            setTimeout(() => {
                setRed(false)
            }, 1000);
        }
    }, [red])

    function isValidEmail(email: string): boolean {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    }

    const { user } = useUser();

    const handleSend = async () => {
        if (!to || !sub || !content || !isValidEmail(to)) {
            setRed(true)
            return
        }
        if (!password) {
            setPassOpen(true)
            return
        }
        if (user && user?.emailAddresses[0]?.emailAddress) {
            setLoading(true)
            const res = await sendEmail(to, sub, user?.emailAddresses[0].emailAddress as string, password, content);
            console.log(res);
            setLoading(false)
            setOpen(false)
            setMessages((prev) => {
                const newMessages = [...prev]
                newMessages.push({
                    by: "bot",
                    content: content
                })
                return newMessages;
            })
            setMessages((prev) => {
                const newMessages = [...prev]
                newMessages.push({
                    by: "user",
                    content: prompt
                })
                return newMessages;
            })
        } else {
            console.error("User or username is not available.");
        }
    }
    return (
        <>
            {open &&
                <div className="fixed z-[100] inset-0 bg-black/60 backdrop-blur-xs flex justify-center items-center p-4">
                    <AnimatePresence>
                        <motion.div
                            initial={{
                                opacity: 0,
                                scale: 0.96
                            }}
                            animate={{
                                opacity: 1,
                                scale: 1
                            }}
                            exit={{
                                opacity: 0,
                                scale: 0.96
                            }}
                            transition={{
                                duration: 0.2
                            }}
                            className='relative bg-card text-card-foreground border border-border p-6 rounded-2xl w-full max-w-[600px] shadow-2xl'>
                            <button type="button" className='absolute text-muted-foreground top-4 right-4 cursor-pointer transition-all hover:text-foreground' onClick={() => {
                                if (!loading) setOpen(false);
                            }} >
                                <X className="h-5 w-5" />
                            </button>
                            <div className='text-lg font-semibold'>
                                Edit &amp; Send via SMTP
                            </div>
                            <div className='bg-border w-full h-[1px] mt-4'></div>
                            <div className='flex flex-col w-full gap-1.5 mt-4'>
                                <div className='text-sm font-medium flex items-center gap-2'>
                                    <span>To Email <span className='text-red-500'>*</span></span>
                                    {red && (!to || !isValidEmail(to)) && <span className='text-xs text-red-500'>{!to ? "To Email is required" : "Email is not valid"}</span>}
                                </div>
                                <div className={cn('relative w-full p-2.5 border border-border bg-background rounded-lg duration-200', red && (!to || !isValidEmail(to)) && "border-red-500")}>
                                    <input type='email' value={to} placeholder="recipient@example.com" className='w-full bg-transparent text-foreground text-sm ring-0 outline-0' onChange={(e) => { setTo(e.target.value); }} />
                                </div>
                            </div>
                            <div className='flex flex-col w-full gap-1.5 mt-4'>
                                <div className='text-sm font-medium flex items-center gap-2'>
                                    <span>Subject <span className='text-red-500'>*</span></span>
                                    {red && !sub && <span className='text-xs text-red-500'>Subject is required</span>}
                                </div>
                                <div className={cn('relative w-full p-2.5 border border-border bg-background rounded-lg duration-200', red && !sub && "border-red-500")}>
                                    <input value={sub} placeholder="Email subject line" className='w-full bg-transparent text-foreground text-sm ring-0 outline-0' onChange={(e) => { setSub(e.target.value); }} />
                                </div>
                            </div>
                            <div className='flex flex-col w-full gap-1.5 mt-4'>
                                <div className='text-sm font-medium flex items-center gap-2'>
                                    <span>Body <span className='text-red-500'>*</span></span>
                                    {red && !content && <span className='text-xs text-red-500'>Body is required</span>}
                                </div>
                                <textarea className={cn('scrollablerow overflow-y-auto resize-none w-full h-[200px] p-2.5 border border-border bg-background rounded-lg text-sm text-foreground outline-0',
                                    red && !content && "border-red-500"
                                )} value={content} onChange={(e) => {
                                    setContent(e.target.value)
                                }} />
                            </div>
                            <Button className='w-full mt-5 cursor-pointer' disabled={loading} onClick={() => {
                                handleSend()
                            }}>
                                {loading ? "Sending..." : "Send Email"}
                            </Button>
                        </motion.div>
                    </AnimatePresence>
                </div>
            }
            <PasswordPopup open={passOpen} to={to} sub={sub} body={content} setOpen={setPassOpen} password={password} setPassword={setPassword} />
        </>
    )
}

export default EmailPopup
