import { Eye, EyeOff, X } from 'lucide-react';
import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from './ui/button';
import sendEmail from '@/app/api/sendEmail';
import { useUser } from '@clerk/nextjs';

interface PasswordProps {
    open: boolean;
    password: string;
    setOpen: React.Dispatch<React.SetStateAction<boolean>>;
    setPassword: React.Dispatch<React.SetStateAction<string>>;
    to: string;
    body: string;
    sub: string;
}
export const PasswordPopup = ({
    open,
    password,
    setOpen,
    setPassword,
    to,
    body,
    sub
}: PasswordProps) => {
    const [show, setShow] = useState<boolean>(false);

    return (
        <>
            {open &&
                <div className="fixed z-[110] inset-0 bg-black/60 backdrop-blur-xs flex justify-center items-center p-4">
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
                            className='relative bg-card text-card-foreground border border-border p-6 rounded-2xl w-full max-w-[400px] shadow-2xl'>
                            <button type="button" className='absolute text-muted-foreground top-4 right-4 cursor-pointer transition-all hover:text-foreground' onClick={() => {
                                setOpen(false);
                            }} >
                                <X className="h-5 w-5" />
                            </button>
                            <div className='font-semibold text-base'>
                                Enter Gmail App Password
                            </div>
                            <p className='text-xs text-muted-foreground mt-1'>
                                Required only for direct SMTP delivery via the local Spring Boot backend.
                            </p>
                            <div className='relative mt-3 w-full p-2.5 pr-9 border border-border bg-background rounded-lg'>
                                <input value={password} placeholder="16-char app password" className='w-full bg-transparent text-foreground text-sm ring-0 outline-0' type={show ? "text" : "password"} onChange={(e) => { setPassword(e.target.value); }} />
                                <button type="button" className='absolute top-[50%] -translate-y-1/2 right-2.5 text-muted-foreground hover:text-foreground cursor-pointer'
                                    onClick={() => { setShow(!show) }}
                                >
                                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                            <div className='w-full flex justify-end items-center mt-4 gap-2'>
                                <Button className='w-full cursor-pointer' disabled={!password}
                                    onClick={() => {
                                        setOpen(false)
                                    }}
                                >
                                    Save &amp; Continue
                                </Button>
                            </div>
                        </motion.div>
                    </AnimatePresence>
                </div>
            }
        </>
    )
}